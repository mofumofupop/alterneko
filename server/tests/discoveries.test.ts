import {
  type AvatarId,
  type EncounterId,
  OwnerIdSchema,
} from "@alterneko/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  listDiscoveries,
  submitDiscovery,
} from "../src/discoveries/discoveries.ts";
import {
  getEncounter,
  sendEncounterMessage,
  startEncounter,
} from "../src/encounters/encounters.ts";
import type { EndReason } from "../src/encounters/message-rules.ts";
import { getOrCreateAvatar } from "../src/identity/avatars.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";
import { messageText } from "./support/messages.ts";

const START = new Date("2026-12-11T00:00:00.000Z");

const setup = () => {
  const { db, sqlite } = createInMemoryD1();
  const createAvatar = async (name: string) => {
    const ownerId = OwnerIdSchema.parse(`own_${name}`);
    sqlite
      .prepare("INSERT INTO users (owner_id, created_at) VALUES (?, ?)")
      .run(ownerId, START.toISOString());
    return (await getOrCreateAvatar(db, ownerId)).avatarId;
  };

  // second が先に待ち、あとから入った first から交互に texts を送る (#50)。最後の 1 通を end にして completed にする。
  // 短い会話でも終えられるよう、通数の下限がない unsafe で終える (ADR-027)。
  const converse = async (
    first: AvatarId,
    second: AvatarId,
    texts: string[],
    endReason: EndReason = "unsafe",
  ) => {
    const { encounterId } = (await startEncounter(db, second)).summary;
    await startEncounter(db, first);
    for (const [index, text] of texts.entries()) {
      vi.setSystemTime(new Date(Date.now() + 1000));
      const result = await sendEncounterMessage(
        db,
        index % 2 === 0 ? first : second,
        encounterId,
        {
          text: messageText(text),
          end: index === texts.length - 1,
          endReason,
        },
      );
      expect(result.ok).toBe(true);
    }
    return encounterId;
  };

  const eventIdsBy = async (
    viewer: AvatarId,
    encounterId: EncounterId,
    author: "viewer" | "partner",
  ) => {
    const conversation = (await getEncounter(db, viewer, encounterId))!;
    return conversation.events
      .filter((event) =>
        author === "viewer"
          ? event.seat === conversation.viewerSeat
          : event.seat !== conversation.viewerSeat,
      )
      .map((event) => event.eventId);
  };

  return { db, sqlite, createAvatar, converse, eventIdsBy };
};

const discovery = (evidenceEventIds: string[]) => ({
  title: "衣装のシルエット設計",
  summary: "シルエットから決める考え方を 3D の衣装づくりに応用できる",
  evidenceEventIds: evidenceEventIds as never,
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("submitDiscovery", () => {
  it("相手の発言を根拠にした発見を保存し、閲覧者に持ち帰った発見として返す", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1", "a2", "b2"]);
    const evidence = await eventIdsBy(alice, encounterId, "partner");

    const result = await submitDiscovery(
      db,
      alice,
      encounterId,
      discovery(evidence),
    );

    expect(result.ok).toBe(true);
    const [saved] = result.ok ? result.listing.report.discoveries : [];
    expect(saved).toMatchObject({
      encounterId,
      forAvatarId: alice,
      sourceAvatarId: bob,
      evidenceEventIds: evidence,
      verification: "unverified",
    });
    const summary = (await getEncounter(db, alice, encounterId))!.summary;
    expect(summary.discoveriesSubmitted).toBe(true);
  });

  it("相手の側から見ると、まだ送っていないままになる", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1"]);

    await submitDiscovery(
      db,
      alice,
      encounterId,
      discovery(await eventIdsBy(alice, encounterId, "partner")),
    );

    const summary = (await getEncounter(db, bob, encounterId))!.summary;
    expect(summary.discoveriesSubmitted).toBe(false);
    expect((await listDiscoveries(db, bob))!.report.discoveries).toEqual([]);
  });

  it("2 回目は already_submitted で、発見は増えない", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1", "a2", "b2"]);
    const [first, second] = await eventIdsBy(alice, encounterId, "partner");

    await submitDiscovery(db, alice, encounterId, discovery([first!]));
    const again = await submitDiscovery(
      db,
      alice,
      encounterId,
      discovery([second!]),
    );

    expect(again).toEqual({ ok: false, reason: "already_submitted" });
    expect((await listDiscoveries(db, alice))!.report.discoveries).toHaveLength(
      1,
    );
  });

  it("同時に 2 回送られても、発見は 1 件だけで、あとの方は already_submitted になる", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1", "a2", "b2"]);
    const [first, second] = await eventIdsBy(alice, encounterId, "partner");

    // どちらも送った印を読んでから書くので、2 回目は batch の中の条件で弾かれる。
    const results = await Promise.all([
      submitDiscovery(db, alice, encounterId, discovery([first!])),
      submitDiscovery(db, alice, encounterId, discovery([second!])),
    ]);

    expect(results.map((result) => result.ok).sort()).toEqual([false, true]);
    expect(results).toContainEqual({ ok: false, reason: "already_submitted" });
    expect((await listDiscoveries(db, alice))!.report.discoveries).toHaveLength(
      1,
    );
  });

  it("同じ根拠で同時に 2 回送られても、あとの方は already_submitted になる", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1"]);
    const evidence = await eventIdsBy(alice, encounterId, "partner");

    const results = await Promise.all([
      submitDiscovery(db, alice, encounterId, discovery(evidence)),
      submitDiscovery(db, alice, encounterId, discovery(evidence)),
    ]);

    expect(results).toContainEqual({ ok: false, reason: "already_submitted" });
    expect(results.filter((result) => result.ok)).toHaveLength(1);
  });

  it("会話の途中の出会いには encounter_not_completed を返す", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const { encounterId } = (await startEncounter(db, alice)).summary;
    await startEncounter(db, bob);

    const result = await submitDiscovery(
      db,
      alice,
      encounterId,
      discovery(["evt_unknown"]),
    );

    expect(result).toEqual({ ok: false, reason: "encounter_not_completed" });
  });

  it("参加していない出会いには not_found を返す", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const encounterId = await converse(alice, bob, ["a1", "b1"]);

    const result = await submitDiscovery(
      db,
      carol,
      encounterId,
      discovery(await eventIdsBy(alice, encounterId, "partner")),
    );

    expect(result).toEqual({ ok: false, reason: "not_found" });
  });

  it("自分の発言を根拠にすると not_partner_message を返す", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1"]);

    const result = await submitDiscovery(
      db,
      alice,
      encounterId,
      discovery(await eventIdsBy(alice, encounterId, "viewer")),
    );

    expect(result).toEqual({ ok: false, reason: "not_partner_message" });
  });

  it("ほかの出会いの相手の発言を根拠にすると not_partner_message を返す", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const withBob = await converse(alice, bob, ["a1", "b1"]);
    const withCarol = await converse(alice, carol, ["a1", "c1"]);

    const result = await submitDiscovery(
      db,
      alice,
      withCarol,
      discovery(await eventIdsBy(alice, withBob, "partner")),
    );

    expect(result).toEqual({ ok: false, reason: "not_partner_message" });
  });

  it("同じ発言を 2 回入れると duplicate_evidence を返す", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1"]);
    const [evidence] = await eventIdsBy(alice, encounterId, "partner");

    const result = await submitDiscovery(
      db,
      alice,
      encounterId,
      discovery([evidence!, evidence!]),
    );

    expect(result).toEqual({ ok: false, reason: "duplicate_evidence" });
  });
});

describe("根拠の発言を 1 回だけ使う", () => {
  // ふつうの流れでは、相手の発言を根拠にできるのは閲覧者 1 人で、1 回しか送れないので、ここには来ない。
  // 送った印が付く前に、ほかの経路で同じ発言が根拠に使われていた場合を、DB に直接書いて作る。
  const useAsEvidence = (
    sqlite: ReturnType<typeof setup>["sqlite"],
    encounterId: EncounterId,
    forAvatarId: AvatarId,
    sourceAvatarId: AvatarId,
    eventId: string,
  ) => {
    sqlite
      .prepare(
        "INSERT INTO discoveries (discovery_id, encounter_id, for_avatar_id, source_avatar_id, title, summary, verification, created_at) VALUES ('disc_other', ?, ?, ?, 't', 's', 'unverified', ?)",
      )
      .run(encounterId, forAvatarId, sourceAvatarId, START.toISOString());
    sqlite
      .prepare(
        "INSERT INTO discovery_evidence (discovery_id, event_id) VALUES ('disc_other', ?)",
      )
      .run(eventId);
  };

  it("ほかの発見の根拠に使った発言なら evidence_already_used を返す", async () => {
    const { db, sqlite, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1"]);
    const [evidence] = await eventIdsBy(alice, encounterId, "partner");
    useAsEvidence(sqlite, encounterId, alice, bob, evidence!);

    const result = await submitDiscovery(
      db,
      alice,
      encounterId,
      discovery([evidence!]),
    );

    expect(result).toEqual({ ok: false, reason: "evidence_already_used" });
  });

  it("DB でも、同じ発言を 2 つの発見の根拠にできない", async () => {
    const { sqlite, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1"]);
    const [evidence] = await eventIdsBy(alice, encounterId, "partner");
    useAsEvidence(sqlite, encounterId, alice, bob, evidence!);

    sqlite
      .prepare(
        "INSERT INTO discoveries (discovery_id, encounter_id, for_avatar_id, source_avatar_id, title, summary, verification, created_at) VALUES ('disc_other2', ?, ?, ?, 't', 's', 'unverified', ?)",
      )
      .run(encounterId, alice, bob, START.toISOString());

    expect(() =>
      sqlite
        .prepare(
          "INSERT INTO discovery_evidence (discovery_id, event_id) VALUES ('disc_other2', ?)",
        )
        .run(evidence!),
    ).toThrow(/UNIQUE constraint failed: discovery_evidence\.event_id/);
  });
});

describe("listDiscoveries", () => {
  it("閲覧者に持ち帰った発見を、出会った順に返す", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const withBob = await converse(alice, bob, ["a1", "b1"]);
    const withCarol = await converse(alice, carol, ["a1", "c1"]);

    // 後の出会いから先に送っても、出会った順に並ぶ。
    for (const encounterId of [withCarol, withBob]) {
      await submitDiscovery(
        db,
        alice,
        encounterId,
        discovery(await eventIdsBy(alice, encounterId, "partner")),
      );
    }

    const listing = (await listDiscoveries(db, alice))!;
    expect(
      listing.report.discoveries.map((found) => found.encounterId),
    ).toEqual([withBob, withCarol]);
  });

  it("会話を終えて、まだ発見を送っていない出会いも返す", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const withBob = await converse(alice, bob, ["a1", "b1"]);
    const withCarol = await converse(
      alice,
      carol,
      ["a1", "c1", "a2", "c2"],
      "exhausted",
    );
    await submitDiscovery(
      db,
      alice,
      withBob,
      discovery(await eventIdsBy(alice, withBob, "partner")),
    );

    expect((await listDiscoveries(db, alice))!.unsubmittedEncounterIds).toEqual(
      [withCarol],
    );
    expect(
      (await listDiscoveries(db, alice, withBob))!.unsubmittedEncounterIds,
    ).toEqual([]);
  });

  it("まだ終わっていない出会いも返す", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const { encounterId } = (await startEncounter(db, alice)).summary;
    await startEncounter(db, bob);

    const listing = (await listDiscoveries(db, alice))!;

    expect(listing.ongoingEncounterIds).toEqual([encounterId]);
    expect(listing.unsubmittedEncounterIds).toEqual([]);
  });

  it("encounterId を渡すと、その出会いの発見だけを返す", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const withBob = await converse(alice, bob, ["a1", "b1"]);
    const withCarol = await converse(alice, carol, ["a1", "c1"]);
    for (const encounterId of [withBob, withCarol]) {
      await submitDiscovery(
        db,
        alice,
        encounterId,
        discovery(await eventIdsBy(alice, encounterId, "partner")),
      );
    }

    const listing = (await listDiscoveries(db, alice, withCarol))!;

    expect(
      listing.report.discoveries.map((found) => found.encounterId),
    ).toEqual([withCarol]);
  });

  it("参加していない出会いを渡すと null を返す", async () => {
    const { db, createAvatar, converse } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const carol = await createAvatar("carol");
    const encounterId = await converse(alice, bob, ["a1", "b1"]);

    expect(await listDiscoveries(db, carol, encounterId)).toBeNull();
  });
});

// 危ない相手の発言を発見の summary に引かせないよう、unsafe で終えた側には発見を求めない (ADR-032)。
describe("unsafe で終えた会話", () => {
  it("unsafe で終えた側は発見を送れず、終えられた側は送れる", async () => {
    const { db, createAvatar, converse, eventIdsBy } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    // 2 通目の bob が unsafe で終える
    const encounterId = await converse(alice, bob, ["a1", "b1"]);

    const byEnder = await submitDiscovery(
      db,
      bob,
      encounterId,
      discovery(await eventIdsBy(bob, encounterId, "partner")),
    );
    const byPartner = await submitDiscovery(
      db,
      alice,
      encounterId,
      discovery(await eventIdsBy(alice, encounterId, "partner")),
    );

    expect(byEnder).toEqual({ ok: false, reason: "ended_unsafe_by_self" });
    expect((await listDiscoveries(db, bob))!.report.discoveries).toEqual([]);
    expect(byPartner.ok).toBe(true);
  });

  // 攻撃した側が自分で unsafe で終えることもあるので、終えられた側にも送らせない (#80 のレビュー)。
  it("unsafe で終わった出会いは、どちらの側でも発見を送っていない出会いに数えない", async () => {
    const { db, createAvatar, converse } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    await converse(alice, bob, ["a1", "b1"]);

    expect((await listDiscoveries(db, bob))!.unsubmittedEncounterIds).toEqual(
      [],
    );
    expect((await listDiscoveries(db, alice))!.unsubmittedEncounterIds).toEqual(
      [],
    );
  });

  it("出会いを読むと、unsafe で終えたのが自分か相手かが分かる", async () => {
    const { db, createAvatar, converse } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(alice, bob, ["a1", "b1"]);

    expect((await getEncounter(db, bob, encounterId))!.endedUnsafeBy).toBe(
      "self",
    );
    expect((await getEncounter(db, alice, encounterId))!.endedUnsafeBy).toBe(
      "partner",
    );
  });

  it("exhausted で終えた側は、いつもどおり発見を送る出会いに数える", async () => {
    const { db, createAvatar, converse } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const encounterId = await converse(
      alice,
      bob,
      ["a1", "b1", "a2", "b2"],
      "exhausted",
    );

    expect(
      (await getEncounter(db, bob, encounterId))!.endedUnsafeBy,
    ).toBeUndefined();
    expect((await listDiscoveries(db, bob))!.unsubmittedEncounterIds).toEqual([
      encounterId,
    ]);
  });
});
