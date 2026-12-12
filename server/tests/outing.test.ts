import { type AvatarId, OwnerIdSchema } from "@alterneko/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  OUTING_WINDOW_HOURS,
  PARTNER_LIMIT,
} from "../src/conversation/limits.ts";
import {
  listDiscoveries,
  submitDiscovery,
} from "../src/discoveries/discoveries.ts";
import { listPendingDiscoveries } from "../src/discoveries/pending.ts";
import { showDiscoveries } from "../src/discoveries/show-discoveries.ts";
import {
  findOngoingEncounter,
  getEncounter,
  sendEncounterMessage,
  startEncounter,
  stopWaiting,
  WAITING_TIMEOUT_SECONDS,
} from "../src/encounters/encounters.ts";
import { getOrCreateAvatar } from "../src/identity/avatars.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";
import { messageText } from "./support/messages.ts";

const START = new Date("2026-12-12T00:00:00.000Z");

const advanceSeconds = (seconds: number) =>
  vi.setSystemTime(new Date(Date.now() + seconds * 1000));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

const setup = () => {
  const { db, sqlite } = createInMemoryD1();
  const createAvatar = async (name: string) => {
    const ownerId = OwnerIdSchema.parse(`own_${name}`);
    sqlite
      .prepare("INSERT INTO users (owner_id, created_at) VALUES (?, ?)")
      .run(ownerId, START.toISOString());
    return (await getOrCreateAvatar(db, ownerId)).avatarId;
  };

  // partner が先に待ち、あとから入った viewer と 4 通で話し終える。viewer だけが発見を送る。
  const meet = async (
    viewer: AvatarId,
    partner: AvatarId,
    endReason: "exhausted" | "unsafe" = "exhausted",
  ) => {
    advanceSeconds(1);
    await startEncounter(db, partner);
    const { summary } = await startEncounter(db, viewer);
    expect(summary.status).toBe("active");
    for (const [index, author] of [
      viewer,
      partner,
      viewer,
      partner,
    ].entries()) {
      advanceSeconds(1);
      const sent = await sendEncounterMessage(db, author, summary.encounterId, {
        text: messageText(`${index + 1} 通目`),
        end: index === 3,
        endReason,
      });
      expect(sent.ok).toBe(true);
    }
    return summary.encounterId;
  };
  const submit = async (
    viewer: AvatarId,
    encounterId: Awaited<ReturnType<typeof meet>>,
  ) => {
    const { results } = await db
      .prepare(
        "SELECT event_id FROM events WHERE encounter_id = ? AND author_avatar_id <> ? LIMIT 1",
      )
      .bind(encounterId, viewer)
      .all<{ event_id: string }>();
    const result = await submitDiscovery(db, viewer, encounterId, {
      title: "発見",
      summary: "相手のご主人の話",
      evidenceEventIds: [results[0]!.event_id] as never,
    });
    expect(result.ok).toBe(true);
  };
  const talk = async (viewer: AvatarId, partner: AvatarId) =>
    submit(viewer, await meet(viewer, partner));
  const showAll = async (viewer: AvatarId) => {
    const pending = await listPendingDiscoveries(db, viewer);
    return showDiscoveries(
      db,
      viewer,
      pending.map(({ id }) => ({ discoveryId: id, relevance: "関係" })),
    );
  };
  // partner が待っているところに viewer が来たとき、2 匹が組まれるか。
  const canMeet = async (viewer: AvatarId, partner: AvatarId) => {
    await startEncounter(db, partner);
    return (await startEncounter(db, viewer)).summary.status === "active";
  };
  return { db, createAvatar, meet, submit, talk, showAll, canMeet };
};

describe("1 回のお出かけで最大 5 人と話す (ADR-034)", () => {
  it(`${PARTNER_LIMIT} 人と順に話し、発見をまとめて見せると、人数は 0 に戻る`, async () => {
    const { db, createAvatar, talk, showAll } = setup();
    const mike = await createAvatar("mike");
    const partners: AvatarId[] = [];
    for (let count = 1; count <= PARTNER_LIMIT; count++) {
      const partner = await createAvatar(`partner${count}`);
      partners.push(partner);
      await talk(mike, partner);
      expect(await listPendingDiscoveries(db, mike)).toHaveLength(count);
    }

    const shown = await showAll(mike);

    expect(shown.ok).toBe(true);
    expect(
      shown.ok &&
        shown.collection.discoveries.map((item) =>
          item.origin === "sample" ? null : item.sourceAvatar.avatarId,
        ),
    ).toEqual(partners);
    expect(await listPendingDiscoveries(db, mike)).toEqual([]);
  });

  it("ほかの人に持ち帰った発見は数えない", async () => {
    const { db, createAvatar, talk } = setup();
    const mike = await createAvatar("mike");
    const tama = await createAvatar("tama");
    await talk(mike, tama);

    expect(await listPendingDiscoveries(db, tama)).toEqual([]);
  });

  it("同じ相手の古い発見が残っていても、新しい発見を見せれば残りに数えない", async () => {
    const { db, createAvatar, meet, submit, showAll } = setup();
    const mike = await createAvatar("mike");
    const tama = await createAvatar("tama");
    // 日を空けて 2 回会い、1 回目の発見をあとから送ると、見せていない発見が 2 件できる。
    const first = await meet(mike, tama);
    advanceSeconds(OUTING_WINDOW_HOURS * 60 * 60);
    const second = await meet(mike, tama);
    await submit(tama, second);
    await showAll(tama);
    await submit(mike, first);
    advanceSeconds(1);
    await submit(mike, second);
    expect(await listPendingDiscoveries(db, mike)).toHaveLength(1);

    expect((await showAll(mike)).ok).toBe(true);

    expect(await listPendingDiscoveries(db, mike)).toEqual([]);
    // 古い発見が残っていても、見せたあとはまた組める。
    await startEncounter(db, tama);
    expect((await startEncounter(db, mike)).summary.status).toBe("active");
  });

  it(`見せていない発見が ${PARTNER_LIMIT} 件を超えたら、新しい ${PARTNER_LIMIT} 件を返す`, async () => {
    const { db, createAvatar, meet, submit } = setup();
    const mike = await createAvatar("mike");
    const encounters = [];
    for (let count = 0; count <= PARTNER_LIMIT; count++) {
      encounters.push(await meet(mike, await createAvatar(`partner${count}`)));
    }
    for (const encounterId of encounters) {
      advanceSeconds(1);
      await submit(mike, encounterId);
    }
    const { results } = await db
      .prepare("SELECT discovery_id FROM discoveries ORDER BY created_at")
      .all<{ discovery_id: string }>();

    expect(
      (await listPendingDiscoveries(db, mike)).map(({ id }) => id),
    ).toEqual(results.slice(1).map((row) => row.discovery_id));
  });
});

describe("残ったままの発見を、いつまでも数えない (ADR-034)", () => {
  // 前の試用で残った発見が、人数と組まない条件に数えられ続けていた (PR #85 のレビュー)。
  it(`${OUTING_WINDOW_HOURS} 時間たった発見は人数に数えないが、あとから見ることはできる`, async () => {
    const { db, createAvatar, talk } = setup();
    const mike = await createAvatar("mike");
    await talk(mike, await createAvatar("tama"));

    advanceSeconds(OUTING_WINDOW_HOURS * 60 * 60 - 1);
    expect(await listPendingDiscoveries(db, mike)).toHaveLength(1);
    advanceSeconds(1);
    expect(await listPendingDiscoveries(db, mike)).toEqual([]);

    const [old] = (await listDiscoveries(db, mike))!.report.discoveries;
    const shown = await showDiscoveries(db, mike, [
      { discoveryId: old!.id, relevance: "前の発見" },
    ]);
    expect(shown.ok).toBe(true);
  });
});

describe("今回もう話した相手とは組まない (ADR-034)", () => {
  // 発見を送ったのが、あとから入る側でも、待っている側でも組まない。
  it.each(["mike", "tama"])(
    "%s が発見をまだ見せていなければ、相手だけが待っていても組まない",
    async (submitter) => {
      const { db, createAvatar, talk } = setup();
      const mike = await createAvatar("mike");
      const tama = await createAvatar("tama");
      await (submitter === "mike" ? talk(mike, tama) : talk(tama, mike));

      await startEncounter(db, tama);
      const { summary } = await startEncounter(db, mike);

      expect(summary.status).toBe("waiting");
      expect(summary.participants).toHaveLength(1);
    },
  );

  it("今回話した相手が前に待っていても、飛ばして別の猫と組む", async () => {
    const { db, createAvatar, talk } = setup();
    const mike = await createAvatar("mike");
    const tama = await createAvatar("tama");
    const shiro = await createAvatar("shiro");
    // しろもたまと話してあるので、しろはたまと組まずに後ろで待つ。
    await talk(mike, tama);
    await talk(shiro, tama);
    await startEncounter(db, tama);
    advanceSeconds(1);
    expect((await startEncounter(db, shiro)).summary.status).toBe("waiting");

    const { summary } = await startEncounter(db, mike);

    expect(summary.status).toBe("active");
    expect(summary.participants[0]!.avatarId).toBe(shiro);
  });

  it("発見を見せたあとは、同じ相手ともまた組める", async () => {
    const { createAvatar, meet, submit, showAll, canMeet } = setup();
    const mike = await createAvatar("mike");
    const tama = await createAvatar("tama");
    const encounterId = await meet(mike, tama);
    await submit(mike, encounterId);
    await submit(tama, encounterId);
    await showAll(mike);
    // 片方だけが見せたうちは、まだ組まない。
    expect(await canMeet(mike, tama)).toBe(false);
    advanceSeconds(WAITING_TIMEOUT_SECONDS);
    await showAll(tama);

    expect(await canMeet(mike, tama)).toBe(true);
  });

  // 発見を見ると、発見のない出会いの相手とすぐまた組まれていた (PR #85 のレビュー)。
  it.each(["exhausted", "unsafe"] as const)(
    "発見を送っていなくても、%s で会話を終えた相手とはすぐには組まない",
    async (endReason) => {
      const { createAvatar, meet, canMeet } = setup();
      const mike = await createAvatar("mike");
      const tama = await createAvatar("tama");
      await meet(mike, tama, endReason);

      expect(await canMeet(mike, tama)).toBe(false);
      advanceSeconds(WAITING_TIMEOUT_SECONDS);
      expect(await canMeet(tama, mike)).toBe(false);
    },
  );

  it(`会話を終えて ${OUTING_WINDOW_HOURS} 時間たてば、発見を見せていない相手ともまた組める`, async () => {
    const { createAvatar, talk, canMeet } = setup();
    const mike = await createAvatar("mike");
    const tama = await createAvatar("tama");
    await talk(mike, tama);

    advanceSeconds(OUTING_WINDOW_HOURS * 60 * 60 - 1);
    expect(await canMeet(mike, tama)).toBe(false);
    advanceSeconds(WAITING_TIMEOUT_SECONDS);

    expect(await canMeet(mike, tama)).toBe(true);
  });

  it("組めずに待っても、期限を過ぎれば no_partner で終わる", async () => {
    const { db, createAvatar, talk } = setup();
    const mike = await createAvatar("mike");
    const tama = await createAvatar("tama");
    await talk(mike, tama);
    await startEncounter(db, tama);
    const first = await startEncounter(db, mike);

    advanceSeconds(WAITING_TIMEOUT_SECONDS);
    const next = await startEncounter(db, mike);

    expect(next.summary.encounterId).not.toBe(first.summary.encounterId);
    const expired = await getEncounter(db, mike, first.summary.encounterId);
    expect(expired!.summary.failureReason).toBe("no_partner");
    expect(next.summary.status).toBe("waiting");
  });
});

// 探している途中で帰ると waiting が残り、もう動かない猫とほかの猫が組まれていた。
describe("発見を見せたら、次の相手を探すのをやめる (ADR-034)", () => {
  it("自分の waiting だけを canceled にし、あとから来た猫と組まれない", async () => {
    const { db, createAvatar, talk, showAll } = setup();
    const mike = await createAvatar("mike");
    const tama = await createAvatar("tama");
    const kuro = await createAvatar("kuro");
    await talk(mike, tama);
    const searching = await startEncounter(db, mike);
    const other = await startEncounter(db, tama);

    await showAll(mike);

    const mine = await getEncounter(db, mike, searching.summary.encounterId);
    expect(mine!.summary.status).toBe("canceled");
    const joined = await startEncounter(db, kuro);
    expect(joined.summary.encounterId).toBe(other.summary.encounterId);
  });

  it("会話の途中 (active) の出会いは取りやめない", async () => {
    const { db, createAvatar, talk, showAll } = setup();
    const mike = await createAvatar("mike");
    const kuro = await createAvatar("kuro");
    await talk(mike, await createAvatar("tama"));
    await startEncounter(db, kuro);
    await startEncounter(db, mike);

    await showAll(mike);

    expect((await findOngoingEncounter(db, mike))!.summary.status).toBe(
      "active",
    );
  });
});

describe("findOngoingEncounter", () => {
  it("期限を過ぎた出会いは、進んでいる出会いとして返さない", async () => {
    const { db, createAvatar } = setup();
    const mike = await createAvatar("mike");
    await startEncounter(db, mike);
    expect(await findOngoingEncounter(db, mike)).not.toBeNull();

    advanceSeconds(WAITING_TIMEOUT_SECONDS);

    expect(await findOngoingEncounter(db, mike)).toBeNull();
  });
});

describe("stopWaiting", () => {
  it("相手を探している出会いを no_partner で終える", async () => {
    const { db, createAvatar } = setup();
    const mike = await createAvatar("mike");
    const { summary } = await startEncounter(db, mike);

    const stopped = await stopWaiting(db, mike, summary.encounterId);

    expect(stopped.summary).toMatchObject({
      status: "failed",
      failureReason: "no_partner",
    });
  });

  it("切り上げる直前に相手と組めていたら、会話を続ける", async () => {
    const { db, createAvatar } = setup();
    const mike = await createAvatar("mike");
    const { summary } = await startEncounter(db, mike);
    await startEncounter(db, await createAvatar("tama"));

    const stopped = await stopWaiting(db, mike, summary.encounterId);

    expect(stopped.summary.status).toBe("active");
  });
});
