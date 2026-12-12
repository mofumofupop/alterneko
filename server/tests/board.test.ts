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
  const createAvatar = async (name: string, presetId = "pink-ribbon") => {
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
  return {
    db,
    sqlite,
    createAvatar,
    eventsBy,
    meet,
    submit,
    take,
    realEntries,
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
    const { db, createAvatar, meet, submit, realEntries } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await meet(alice, bob);
    await submit(alice, bob, encounterId);
    await postToBoard(db, alice, {
      did: "去年の春から、毎朝 15 分だけコードを書くのを続けている。",
      aftermath: null,
    });

    expect(await realEntries(alice)).toEqual([]);
    expect(await realEntries(bob)).toEqual([
      expect.objectContaining({ kind: "post" }),
    ]);
  });

  it(`持ち帰られた猫の少ない順、同じなら新しい順に ${BOARD_READ_COUNT} 件まで出す`, async () => {
    const { db, createAvatar, take, realEntries } = setup();
    const reader = await createAvatar("reader");
    const authors = await Promise.all(
      ["a", "b", "c", "d"].map((name) => createAvatar(name)),
    );
    const postIds: string[] = [];
    for (const author of authors) {
      await postToBoard(db, author, {
        did: `${author} のご主人が、去年から毎朝 15 分だけ続けていること。`,
        aftermath: null,
      });
      postIds.push(
        (await realEntries(reader)).find(
          ({ evidenceId }) => !postIds.includes(evidenceId),
        )!.evidenceId,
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
});

describe("腐る文", () => {
  const postedBy = async (context: ReturnType<typeof setup>) => {
    const author = await context.createAvatar("author");
    await postToBoard(context.db, author, {
      did: "去年の春から、毎朝 15 分だけコードを書くのを続けている。",
      aftermath: null,
    });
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

  it(`同じ猫が ${BOARD_ROT_TAKERS} 回持ち帰っても腐らず、別々の ${BOARD_ROT_TAKERS} 匹なら腐る`, async () => {
    const context = setup();
    const { createAvatar, take, realEntries } = context;
    await postedBy(context);
    const readers = await Promise.all(
      Array.from({ length: BOARD_ROT_TAKERS + 1 }, (_, index) =>
        createAvatar(`reader${index}`),
      ),
    );
    const [entry] = await realEntries(readers[0]!);
    for (let count = 0; count < BOARD_ROT_TAKERS; count++) {
      expect((await take(readers[0]!, entry!.evidenceId)).ok).toBe(true);
    }
    expect(await realEntries(readers[0]!)).toHaveLength(1);

    for (const reader of readers.slice(1, BOARD_ROT_TAKERS)) {
      expect((await take(reader, entry!.evidenceId)).ok).toBe(true);
    }

    expect(await realEntries(readers[BOARD_ROT_TAKERS]!)).toEqual([]);
    expect((await take(readers[BOARD_ROT_TAKERS]!, entry!.evidenceId)).ok).toBe(
      false,
    );
  });

  it("一度持ち帰った文も、腐るまではまた読める", async () => {
    const context = setup();
    const { createAvatar, take, realEntries } = context;
    await postedBy(context);
    const reader = await createAvatar("reader");
    const [entry] = await realEntries(reader);
    await take(reader, entry!.evidenceId);

    expect(await realEntries(reader)).toEqual([entry]);
  });

  it("withdraw_from_board を呼ぶと、それまでの発言と貼り紙は出ず、そのあとの貼り紙はまた出る", async () => {
    const { db, createAvatar, meet, submit, take, realEntries } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const encounterId = await meet(alice, bob);
    const evidence = await submit(alice, bob, encounterId);
    await postToBoard(db, bob, {
      did: "去年の春から、毎朝 15 分だけコードを書くのを続けている。",
      aftermath: null,
    });
    const taken = await take(carol, evidence);
    advance(1000);

    await withdrawFromBoard(db, bob);

    expect(await realEntries(carol)).toEqual([]);
    expect((await take(carol, evidence)).ok).toBe(false);
    // すでに持ち帰った発見は残る
    expect(
      (await listBoardDiscoveries(db, carol)).map(({ id }) => id),
    ).toContain(taken.ok ? taken.discoveryId : never());

    advance(1000);
    await postToBoard(db, bob, {
      did: "下げたあとに、また毎朝 15 分だけコードを書くのを始めた。",
      aftermath: null,
    });
    expect(await realEntries(carol)).toEqual([
      expect.objectContaining({ kind: "post" }),
    ]);
  });
});

describe("見本", () => {
  it(`本物の文が ${BOARD_READ_COUNT} 件に足りないときだけ、足りない分を見本で埋める`, async () => {
    const { db, createAvatar } = setup();
    const reader = await createAvatar("reader");
    expect((await readBoard(db, reader)).map(({ kind }) => kind)).toEqual(
      Array(BOARD_READ_COUNT).fill("sample"),
    );

    for (const name of ["a", "b", "c"]) {
      await postToBoard(db, await createAvatar(name), {
        did: `${name} のご主人が、去年から毎朝 15 分だけ続けていること。`,
        aftermath: null,
      });
    }
    expect((await readBoard(db, reader)).map(({ kind }) => kind)).toEqual(
      Array(BOARD_READ_COUNT).fill("post"),
    );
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
    const bob = await createAvatar("bob", "white-plain");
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
        "UPDATE avatars SET display_name = 'ぼぶ', preset_id = 'pink-ribbon' WHERE avatar_id = ?",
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
          appearancePresetId: "white-plain",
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
