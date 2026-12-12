import { type AvatarId, OwnerIdSchema } from "@alterneko/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PARTNER_LIMIT } from "../src/conversation/limits.ts";
import { submitDiscovery } from "../src/discoveries/discoveries.ts";
import { listPendingDiscoveries } from "../src/discoveries/pending.ts";
import { showDiscoveries } from "../src/discoveries/show-discoveries.ts";
import {
  sendEncounterMessage,
  startEncounter,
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
  const meet = async (viewer: AvatarId, partner: AvatarId) => {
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
  return { db, createAvatar, meet, submit, talk, showAll };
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
        shown.collection.discoveries.map((item) => item.sourceAvatar.avatarId),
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
    // 発見を送る前なら、同じ相手とも組めるので、見せていない発見が 2 件できる。
    const first = await meet(mike, tama);
    const second = await meet(mike, tama);
    await submit(mike, first);
    advanceSeconds(1);
    await submit(mike, second);
    expect(await listPendingDiscoveries(db, mike)).toHaveLength(1);

    expect((await showAll(mike)).ok).toBe(true);

    expect(await listPendingDiscoveries(db, mike)).toEqual([]);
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
    const { db, createAvatar, talk, showAll } = setup();
    const mike = await createAvatar("mike");
    const tama = await createAvatar("tama");
    await talk(mike, tama);
    await showAll(mike);

    await startEncounter(db, tama);
    const { summary } = await startEncounter(db, mike);

    expect(summary.status).toBe("active");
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
    expect(next.summary.status).toBe("waiting");
  });
});
