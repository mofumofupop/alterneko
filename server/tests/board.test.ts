import {
  type AvatarId,
  type EncounterId,
  type EventId,
  OwnerIdSchema,
} from "@alterneko/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  listBoardDiscoveries,
  postToBoard,
  readBoard,
  takeFromBoard,
  withdrawFromBoard,
} from "../src/board/board.ts";
import { BOARD_SAMPLES } from "../src/board/samples.ts";
import {
  BOARD_POST_AFTERMATH_MAX_LENGTH,
  BOARD_POST_DID_LENGTH,
  BOARD_READ_COUNT,
  BOARD_ROT_DAYS,
  BOARD_ROT_TAKERS,
} from "../src/conversation/limits.ts";
import { submitDiscovery } from "../src/discoveries/discoveries.ts";
import { showDiscoveries } from "../src/discoveries/show-discoveries.ts";
import {
  sendEncounterMessage,
  startEncounter,
} from "../src/encounters/encounters.ts";
import { getOrCreateAvatar } from "../src/identity/avatars.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";
import { messageText } from "./support/messages.ts";

const START = new Date("2026-12-12T00:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

const advance = (ms: number) => vi.setSystemTime(new Date(Date.now() + ms));

const setup = () => {
  const { db, sqlite } = createInMemoryD1();
  const createAvatar = async (
    name: string,
    presetId = "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
  ) => {
    const ownerId = OwnerIdSchema.parse(`own_${name}`);
    sqlite
      .prepare("INSERT INTO users (owner_id, created_at) VALUES (?, ?)")
      .run(ownerId, START.toISOString());
    const { avatarId } = await getOrCreateAvatar(db, ownerId);
    sqlite
      .prepare(
        "UPDATE avatars SET display_name = ?, preset_id = ? WHERE avatar_id = ?",
      )
      .run(name, presetId, avatarId);
    return avatarId;
  };
  const eventsBy = (encounterId: EncounterId, authorAvatarId: AvatarId) =>
    (
      sqlite
        .prepare(
          "SELECT event_id FROM events WHERE encounter_id = ? AND author_avatar_id = ? ORDER BY sequence",
        )
        .all(encounterId, authorAvatarId) as { event_id: EventId }[]
    ).map(({ event_id }) => event_id);
  // 4 通話して終えた出会いを作る。second が先に待ち、あとから入った first が先に話す (#50)。
  const meet = async (
    first: AvatarId,
    second: AvatarId,
    endReason: "exhausted" | "unsafe" = "exhausted",
  ) => {
    const { summary } = await startEncounter(db, second);
    await startEncounter(db, first);
    const { encounterId } = summary;
    for (const [index, speaker] of [first, second, first, second].entries()) {
      await sendEncounterMessage(db, speaker, encounterId, {
        text: messageText(`${index + 1} 通目`),
        end: index === 3,
        endReason,
      });
    }
    advance(60 * 1000);
    return encounterId;
  };
  // viewer が、相手の最初の発言を根拠に発見を送る。根拠に選ばれた発言だけが掲示板に載る。
  const submit = async (
    viewer: AvatarId,
    partner: AvatarId,
    encounterId: EncounterId,
  ) => {
    const [evidence] = eventsBy(encounterId, partner);
    const result = await submitDiscovery(db, viewer, encounterId, {
      title: "発見の題",
      summary: "発見の要約",
      evidenceEventIds: [evidence!],
    });
    expect(result.ok ? "ok" : result.reason).toBe("ok");
    return evidence!;
  };
  const take = (reader: AvatarId, evidenceId: string) =>
    takeFromBoard(db, reader, {
      evidenceId,
      title: "掲示板で読んだ題",
      summary: "掲示板で読んだ要約",
    });
  const realEntries = async (reader: AvatarId) =>
    (await readBoard(db, reader)).filter(({ kind }) => kind !== "sample");
  // 相手が見つからずに終わった出会いを作る。待ち時間を進める代わりに、状態を直接 no_partner にする。
  const failWithoutPartner = async (avatarId: AvatarId) => {
    // どれがいちばん新しい出会いかを、入った時刻で決められるようにずらす
    advance(1000);
    const { summary } = await startEncounter(db, avatarId);
    sqlite
      .prepare(
        "UPDATE encounters SET status = 'failed', failure_reason = 'no_partner', ended_at = ? WHERE encounter_id = ?",
      )
      .run(new Date().toISOString(), summary.encounterId);
  };
  // 相手が見つからなかった出会いを 1 つ作ってから、貼り紙を 1 枚貼る。
  const post = async (
    author: AvatarId,
    did = "去年の春から、毎朝 15 分だけコードを書くのを続けている。",
  ) => {
    await failWithoutPartner(author);
    const postId = await postToBoard(db, author, { did, aftermath: null });
    expect(postId).not.toBeNull();
    return postId!;
  };
  return {
    db,
    sqlite,
    createAvatar,
    eventsBy,
    meet,
    submit,
    take,
    realEntries,
    failWithoutPartner,
    post,
  };
};

describe("掲示板に載る文", () => {
  it("発見の根拠に選ばれた発言だけが載り、ほかの発言は載らない", async () => {
    const { createAvatar, eventsBy, meet, submit, realEntries } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const encounterId = await meet(alice, bob);
    const evidence = await submit(alice, bob, encounterId);

    const entries = await realEntries(carol);

    expect(entries).toEqual([
      { kind: "line", evidenceId: evidence, text: expect.any(String) },
    ]);
    const [, notChosen] = eventsBy(encounterId, bob);
    expect(entries.map(({ evidenceId }) => evidenceId)).not.toContain(
      notChosen,
    );
  });

  it("掲示板のことを伝える前からある出会い (on_board が 0) の発言は載らない", async () => {
    const { sqlite, createAvatar, meet, submit, realEntries } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const encounterId = await meet(alice, bob);
    sqlite
      .prepare("UPDATE encounters SET on_board = 0 WHERE encounter_id = ?")
      .run(encounterId);
    await submit(alice, bob, encounterId);

    expect(await realEntries(carol)).toEqual([]);
  });

  it("unsafe で終えた出会いの発言は載らない (ADR-032)", async () => {
    const { createAvatar, meet, submit, realEntries } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    // bob が unsafe で終えたので、終えられた alice は送ってよい。
    const encounterId = await meet(alice, bob, "unsafe");
    await submit(alice, bob, encounterId);

    expect(await realEntries(carol)).toEqual([]);
  });

  it("自分が参加した出会いの発言と、自分の貼り紙は出ない", async () => {
    const { createAvatar, meet, submit, post, realEntries } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await meet(alice, bob);
    await submit(alice, bob, encounterId);
    await post(alice);

    expect(await realEntries(alice)).toEqual([]);
    expect(await realEntries(bob)).toEqual([
      expect.objectContaining({ kind: "post" }),
    ]);
  });

  it(`持ち帰られた猫の少ない順、同じなら新しい順に ${BOARD_READ_COUNT} 件まで出す`, async () => {
    const { createAvatar, take, post, realEntries } = setup();
    const reader = await createAvatar("reader");
    const authors = await Promise.all(
      ["a", "b", "c", "d"].map((name) => createAvatar(name)),
    );
    const postIds: string[] = [];
    for (const author of authors) {
      postIds.push(
        await post(
          author,
          `${author} のご主人が、去年から毎朝 15 分だけ続けていること。`,
        ),
      );
      advance(60 * 1000);
    }
    // いちばん新しい貼り紙を、ほかの猫が 1 回持ち帰る。
    const other = await createAvatar("other");
    await take(other, postIds[3]!);

    const entries = await realEntries(reader);

    expect(entries.map(({ evidenceId }) => evidenceId)).toEqual([
      postIds[2],
      postIds[1],
      postIds[0],
    ]);
  });

  it("同じ書き手の文は、1 回の読み取りに 1 件だけ出す", async () => {
    const { createAvatar, take, post, realEntries } = setup();
    const reader = await createAvatar("reader");
    const author = await createAvatar("author");
    const older = await post(
      author,
      "去年の春から、毎朝 15 分だけ散歩を続けている。",
    );
    advance(60 * 1000);
    const newer = await post(
      author,
      "先月から、毎晩 10 分だけ日記を書くのを続けている。",
    );

    expect(
      (await realEntries(reader)).map(({ evidenceId }) => evidenceId),
    ).toEqual([newer]);

    // 新しいほうを持ち帰ると、次の読み取りで古いほうが出る
    await take(reader, newer);
    expect(
      (await realEntries(reader)).map(({ evidenceId }) => evidenceId),
    ).toEqual([older]);
  });

  it("1 件の発見が同じ猫の発言を何通も根拠にしても、1 件だけ出す", async () => {
    const { db, createAvatar, eventsBy, meet, realEntries } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const encounterId = await meet(alice, bob);
    const result = await submitDiscovery(db, alice, encounterId, {
      title: "発見の題",
      summary: "発見の要約",
      evidenceEventIds: eventsBy(encounterId, bob),
    });
    expect(result.ok).toBe(true);

    expect(await realEntries(carol)).toEqual([
      expect.objectContaining({ kind: "line" }),
    ]);
  });
});

describe("貼り紙", () => {
  it("相手が見つからなかった出会いがなければ貼れない", async () => {
    const { db, createAvatar } = setup();
    const author = await createAvatar("author");

    expect(
      await postToBoard(db, author, {
        did: "去年の春から、毎朝 15 分だけコードを書くのを続けている。",
        aftermath: null,
      }),
    ).toBeNull();
  });

  it("相手が見つからなかった出会い 1 回につき 1 枚だけ貼れる", async () => {
    const { db, createAvatar, failWithoutPartner, post } = setup();
    const author = await createAvatar("author");
    await post(author);
    const again = () =>
      postToBoard(db, author, {
        did: "続けて、毎晩 10 分だけ日記を書くのも始めている。",
        aftermath: null,
      });

    expect(await again()).toBeNull();

    await failWithoutPartner(author);
    expect(await again()).not.toBeNull();
  });

  it("前の no_partner の出会いが残っていても、2 枚目は貼れない", async () => {
    const { db, createAvatar, failWithoutPartner, post } = setup();
    const author = await createAvatar("author");
    await failWithoutPartner(author);
    await failWithoutPartner(author);
    await post(author);

    expect(
      await postToBoard(db, author, {
        did: "続けて、毎晩 10 分だけ日記を書くのも始めている。",
        aftermath: null,
      }),
    ).toBeNull();
  });

  it("いちばん新しい出会いが on_board = 0 なら貼れない", async () => {
    const { db, sqlite, createAvatar, failWithoutPartner } = setup();
    const author = await createAvatar("author");
    await failWithoutPartner(author);
    sqlite.prepare("UPDATE encounters SET on_board = 0").run();

    expect(
      await postToBoard(db, author, {
        did: "去年の春から、毎朝 15 分だけコードを書くのを続けている。",
        aftermath: null,
      }),
    ).toBeNull();
  });
});

describe("腐る文", () => {
  const postedBy = async (context: ReturnType<typeof setup>) => {
    const author = await context.createAvatar("author");
    await context.post(author);
    return author;
  };

  it(`${BOARD_ROT_DAYS} 日たった文は出ず、持ち帰れない。持ち帰った発見はそのあとも見せられる`, async () => {
    const context = setup();
    const { db, createAvatar, take, realEntries } = context;
    await postedBy(context);
    const reader = await createAvatar("reader");
    const [entry] = await realEntries(reader);
    const taken = await take(reader, entry!.evidenceId);

    advance(BOARD_ROT_DAYS * DAY);

    expect(await realEntries(reader)).toEqual([]);
    expect((await take(reader, entry!.evidenceId)).ok).toBe(false);
    const shown = await showDiscoveries(db, reader, [
      {
        discoveryId: taken.ok ? taken.discoveryId : never(),
        relevance: "関係",
      },
    ]);
    expect(shown.ok).toBe(true);
  });

  it(`別々の ${BOARD_ROT_TAKERS} 匹に持ち帰られた文は腐る`, async () => {
    const context = setup();
    const { createAvatar, take, realEntries } = context;
    await postedBy(context);
    const readers = await Promise.all(
      Array.from({ length: BOARD_ROT_TAKERS + 1 }, (_, index) =>
        createAvatar(`reader${index}`),
      ),
    );
    const [entry] = await realEntries(readers[0]!);
    for (const reader of readers.slice(0, BOARD_ROT_TAKERS - 1)) {
      expect((await take(reader, entry!.evidenceId)).ok).toBe(true);
    }
    expect(await realEntries(readers[BOARD_ROT_TAKERS]!)).toEqual([entry]);

    expect(
      (await take(readers[BOARD_ROT_TAKERS - 1]!, entry!.evidenceId)).ok,
    ).toBe(true);

    expect(await realEntries(readers[BOARD_ROT_TAKERS]!)).toEqual([]);
    expect((await take(readers[BOARD_ROT_TAKERS]!, entry!.evidenceId)).ok).toBe(
      false,
    );
  });

  it("持ち帰った文は、その猫の次の read_board に出ず、take_from_board も断る", async () => {
    const context = setup();
    const { db, createAvatar, meet, submit, take, realEntries } = context;
    await postedBy(context);
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const reader = await createAvatar("reader");
    const line = await submit(alice, bob, await meet(alice, bob));
    const [post] = (await realEntries(reader)).filter(
      ({ kind }) => kind === "post",
    );

    expect((await take(reader, post!.evidenceId)).ok).toBe(true);
    expect((await take(reader, line)).ok).toBe(true);

    expect(await realEntries(reader)).toEqual([]);
    expect(await take(reader, post!.evidenceId)).toEqual({
      ok: false,
      reason: "not_on_board",
    });
    expect((await take(reader, line)).ok).toBe(false);
    expect(await listBoardDiscoveries(db, reader)).toHaveLength(2);
  });

  // 同時に 2 回呼ばれると、どちらも読める文として確かめたあとに入れようとする。そのときは DB が 2 件目を断る。
  it.each([
    ["evidence_event_id", "line"],
    ["evidence_post_id", "post"],
    ["evidence_sample_id", "sample"],
  ] as const)(
    "%s が同じ持ち帰りを、同じ猫に 2 件入れられない",
    async (column, kind) => {
      const context = setup();
      const { sqlite, createAvatar, meet, submit, post } = context;
      const alice = await createAvatar("alice");
      const bob = await createAvatar("bob");
      const reader = await createAvatar("reader");
      const evidence =
        kind === "line"
          ? await submit(alice, bob, await meet(alice, bob))
          : kind === "post"
            ? await post(bob)
            : BOARD_SAMPLES[0].id;
      const insert = (discoveryId: string) =>
        sqlite
          .prepare(
            `INSERT INTO board_discoveries (discovery_id, for_avatar_id, ${column}, title, summary, created_at)
            VALUES (?, ?, ?, '題', '要約', ?)`,
          )
          .run(discoveryId, reader, evidence, START.toISOString());
      insert("disc_first");

      expect(() => insert("disc_second")).toThrow(/UNIQUE/);
    },
  );

  it("withdraw_from_board を呼ぶと、それまでの発言と貼り紙は出ず、そのあとの貼り紙はまた出る", async () => {
    const { db, createAvatar, meet, submit, take, post, realEntries } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const encounterId = await meet(alice, bob);
    const evidence = await submit(alice, bob, encounterId);
    await post(bob);
    const taken = await take(carol, evidence);
    advance(1000);

    await withdrawFromBoard(db, bob);

    // dave はまだ何も持ち帰っていないので、出ないのは下げたからだと分かる
    const dave = await createAvatar("dave");
    expect(await realEntries(carol)).toEqual([]);
    expect(await realEntries(dave)).toEqual([]);
    expect((await take(dave, evidence)).ok).toBe(false);
    // すでに持ち帰った発見は残る
    expect(
      (await listBoardDiscoveries(db, carol)).map(({ id }) => id),
    ).toContain(taken.ok ? taken.discoveryId : never());

    advance(1000);
    await post(bob, "下げたあとに、また毎朝 15 分だけコードを書くのを始めた。");
    expect(await realEntries(carol)).toEqual([
      expect.objectContaining({ kind: "post" }),
    ]);
  });
});

describe("見本", () => {
  it(`本物の文が ${BOARD_READ_COUNT} 件に足りないときだけ、足りない分を見本で埋め、埋まったら見本は持ち帰れない`, async () => {
    const { db, createAvatar, post, take } = setup();
    const reader = await createAvatar("reader");
    expect((await readBoard(db, reader)).map(({ kind }) => kind)).toEqual(
      Array(BOARD_READ_COUNT).fill("sample"),
    );

    for (const name of ["a", "b", "c"]) {
      await post(
        await createAvatar(name),
        `${name} のご主人が、去年から毎朝 15 分だけ続けていること。`,
      );
    }
    expect((await readBoard(db, reader)).map(({ kind }) => kind)).toEqual(
      Array(BOARD_READ_COUNT).fill("post"),
    );
    expect((await take(reader, BOARD_SAMPLES[0].id)).ok).toBe(false);
  });

  it("持ち帰った見本は、その猫の次の read_board に出ず、take_from_board も断る", async () => {
    const { db, createAvatar, take } = setup();
    const reader = await createAvatar("reader");
    const sampleIds = BOARD_SAMPLES.map(({ id }) => id);
    const [kept, ...taken] = sampleIds;
    for (const id of taken) {
      expect((await take(reader, id)).ok).toBe(true);
    }

    expect(
      (await readBoard(db, reader)).map(({ evidenceId }) => evidenceId),
    ).toEqual([kept]);
    expect((await take(reader, taken[0]!)).ok).toBe(false);
  });

  it("見本から持ち帰った発見は、show_discoveries で見本の印が付き、猫が付かない", async () => {
    const { db, createAvatar, take } = setup();
    const reader = await createAvatar("reader");
    const taken = await take(reader, BOARD_SAMPLES[0].id);

    const shown = await showDiscoveries(db, reader, [
      {
        discoveryId: taken.ok ? taken.discoveryId : never(),
        relevance: "関係",
      },
    ]);

    expect(shown.ok && shown.collection.discoveries).toEqual([
      expect.not.objectContaining({ sourceAvatar: expect.anything() }),
    ]);
    expect(shown.ok && shown.collection.discoveries[0]?.origin).toBe("sample");
  });

  it.each(BOARD_SAMPLES)(
    "$id は貼り紙と同じ文字数の決まりに収まる",
    (sample) => {
      expect([...sample.did].length).toBeGreaterThanOrEqual(
        BOARD_POST_DID_LENGTH.min,
      );
      expect([...sample.did].length).toBeLessThanOrEqual(
        BOARD_POST_DID_LENGTH.max,
      );
      if ("aftermath" in sample) {
        expect([...sample.aftermath].length).toBeLessThanOrEqual(
          BOARD_POST_AFTERMATH_MAX_LENGTH,
        );
      }
    },
  );
});

describe("掲示板の発見を見せる", () => {
  it("書いた猫の、書いたときの表示名と外見を返し、出会いの発見と一緒に見せられる", async () => {
    const { db, sqlite, createAvatar, meet, submit, take } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar(
      "bob",
      "mint1-FAF6FA75DAD0DAEBF117495822D5CA",
    );
    const carol = await createAvatar("carol");
    const encounterId = await meet(alice, bob);
    const evidence = await submit(alice, bob, encounterId);
    // carol は bob と出会ったうえで、掲示板でも bob の発言を読む
    const met = await meet(carol, bob);
    await submit(carol, bob, met);
    const taken = await take(carol, evidence);
    // 読んだあとに bob が名前と外見を変えても、書いたときのものを出す
    sqlite
      .prepare(
        "UPDATE avatars SET display_name = 'ぼぶ', preset_id = 'mint1-FFB4CC75DAD0EE96AB17495822D5CA' WHERE avatar_id = ?",
      )
      .run(bob);
    const encounterDiscovery = sqlite
      .prepare(
        "SELECT discovery_id FROM discoveries WHERE for_avatar_id = ? AND encounter_id = ?",
      )
      .get(carol, met) as { discovery_id: string };

    const shown = await showDiscoveries(db, carol, [
      {
        discoveryId: taken.ok ? taken.discoveryId : never(),
        relevance: "掲示板で読んだ",
      },
      {
        discoveryId: encounterDiscovery.discovery_id as never,
        relevance: "会って聞いた",
      },
    ]);

    expect(shown.ok && shown.collection.discoveries).toEqual([
      expect.objectContaining({
        origin: "encounter",
        sourceAvatar: expect.objectContaining({ avatarId: bob }),
      }),
      expect.objectContaining({
        origin: "board",
        sourceAvatar: {
          avatarId: bob,
          displayName: "bob",
          appearancePresetId: "mint1-FAF6FA75DAD0DAEBF117495822D5CA",
        },
        relevance: { summary: "掲示板で読んだ" },
      }),
    ]);
    const relevance = sqlite
      .prepare("SELECT relevance FROM board_discoveries WHERE discovery_id = ?")
      .get(taken.ok ? taken.discoveryId : never()) as { relevance: string };
    expect(relevance.relevance).toBe("掲示板で読んだ");
  });

  it("ほかの猫が持ち帰った掲示板の発見は見せられない", async () => {
    const { db, createAvatar, take } = setup();
    const reader = await createAvatar("reader");
    const other = await createAvatar("other");
    const taken = await take(reader, BOARD_SAMPLES[0].id);

    const shown = await showDiscoveries(db, other, [
      {
        discoveryId: taken.ok ? taken.discoveryId : never(),
        relevance: "関係",
      },
    ]);

    expect(shown).toMatchObject({ ok: false, reason: "not_found" });
  });
});

const never = (): never => {
  throw new Error("ここには来ない");
};
