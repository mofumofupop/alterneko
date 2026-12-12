import {
  type AvatarId,
  type DiscoveryId,
  OwnerIdSchema,
} from "@alterneko/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { showDiscoveries } from "../src/discoveries/show-discoveries.ts";
import {
  sendEncounterMessage,
  startEncounter,
} from "../src/encounters/encounters.ts";
import { getOrCreateAvatar } from "../src/identity/avatars.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";
import { messageText } from "./support/messages.ts";

const START = new Date("2026-12-11T00:00:00.000Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

const setup = () => {
  const { db, sqlite } = createInMemoryD1();
  const createAvatar = async (name: string, presetId: string) => {
    const ownerId = OwnerIdSchema.parse(`own_${name}`);
    sqlite
      .prepare("INSERT INTO users (owner_id, created_at) VALUES (?, ?)")
      .run(ownerId, START.toISOString());
    const { avatarId } = await getOrCreateAvatar(db, ownerId);
    setPreset(avatarId, presetId);
    setName(avatarId, name);
    return avatarId;
  };
  const setPreset = (avatarId: AvatarId, presetId: string) => {
    sqlite
      .prepare("UPDATE avatars SET preset_id = ? WHERE avatar_id = ?")
      .run(presetId, avatarId);
  };
  const setName = (avatarId: AvatarId, displayName: string) => {
    sqlite
      .prepare("UPDATE avatars SET display_name = ? WHERE avatar_id = ?")
      .run(displayName, avatarId);
  };
  // 2 人を組ませ、1 通ずつ話して終えた出会いを作る。second が先に待ち、あとから入った first が先に話す (#50)。
  const meet = async (first: AvatarId, second: AvatarId) => {
    const { summary } = await startEncounter(db, second);
    await startEncounter(db, first);
    await sendEncounterMessage(db, first, summary.encounterId, {
      text: messageText("はじめまして"),
      end: false,
    });
    await sendEncounterMessage(db, second, summary.encounterId, {
      text: messageText("またね"),
      // 2 通で終えられるよう、通数の下限がない unsafe で終える (ADR-027)。
      end: true,
      endReason: "unsafe",
    });
    vi.setSystemTime(new Date(Date.now() + 60 * 1000));
    return summary.encounterId;
  };
  // 同じ出会いの発見を 2 件作るような、submit_discoveries の検証では作れない状態も試すので、発見を直接入れる。
  const addDiscovery = (
    discoveryId: string,
    encounterId: string,
    forAvatarId: AvatarId,
    sourceAvatarId: AvatarId,
  ) => {
    sqlite
      .prepare(
        `INSERT INTO discoveries (discovery_id, encounter_id, for_avatar_id, source_avatar_id, title, summary, verification, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 'unverified', ?)`,
      )
      .run(
        discoveryId,
        encounterId,
        forAvatarId,
        sourceAvatarId,
        `${discoveryId} の題`,
        `${discoveryId} の要約`,
        new Date().toISOString(),
      );
    return discoveryId as DiscoveryId;
  };
  const relevanceOf = (discoveryId: string) =>
    sqlite
      .prepare("SELECT relevance FROM discoveries WHERE discovery_id = ?")
      .get(discoveryId)?.relevance;
  return {
    db,
    createAvatar,
    setPreset,
    setName,
    meet,
    addDiscovery,
    relevanceOf,
  };
};

describe("showDiscoveries", () => {
  it("移行後に旧 Worker が保存した外見も初期の5色で返す", async () => {
    const { db, createAvatar, meet, addDiscovery } = setup();
    const a = await createAvatar("alice", "blue-glasses"),
      b = await createAvatar("bob", "pink-ribbon");
    const id = addDiscovery("disc_legacy", await meet(a, b), a, b);
    const result = await showDiscoveries(db, a, [
      { discoveryId: id, relevance: "旧版の確認" },
    ]);
    const appearancePresetId = "mint1-FAF6FA75DAD0DAEBF117495822D5CA";
    expect(result.ok && result.collection).toMatchObject({
      viewerAvatar: { appearancePresetId },
      discoveries: [{ sourceAvatar: { appearancePresetId } }],
    });
  });

  it("自由配色でも相手は出会った時、本人は表示時の配色を使う", async () => {
    const { db, createAvatar, setPreset, meet, addDiscovery } = setup();
    const then = "mint1-0102030405060708090A0B0C0D0E0F";
    const now = "mint1-ABCDEF123456123456ABCDEFABCDEF";
    const a = await createAvatar(
        "alice",
        "mint1-FAF6FA75DAD0DAEBF117495822D5CA",
      ),
      b = await createAvatar("bob", then);
    const id = addDiscovery("disc_colors", await meet(a, b), a, b);
    setPreset(b, "mint1-FAF6FA75DAD0DAEBF117495822D5CA");
    setPreset(a, now);
    const result = await showDiscoveries(db, a, [
      { discoveryId: id, relevance: "色の確認" },
    ]);
    expect(result.ok && result.collection).toMatchObject({
      viewerAvatar: { appearancePresetId: now },
      discoveries: [{ sourceAvatar: { appearancePresetId: then } }],
    });
  });

  it("出会った順に並べ、相手の表示名と外見は出会ったとき、本人の外見は呼んだ時点のものにする", async () => {
    const { db, createAvatar, setPreset, setName, meet, addDiscovery } =
      setup();
    const alice = await createAvatar(
      "alice",
      "mint1-93B8EF75DAD0DAEBF117495822D5CA",
    );
    const bob = await createAvatar(
      "bob",
      "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
    );
    const carol = await createAvatar(
      "carol",
      "mint1-FAF6FA75DAD0DAEBF117495822D5CA",
    );
    const fromBob = addDiscovery(
      "disc_bob",
      await meet(alice, bob),
      alice,
      bob,
    );
    const fromCarol = addDiscovery(
      "disc_carol",
      await meet(alice, carol),
      alice,
      carol,
    );
    setPreset(bob, "mint1-FAF6FA75DAD0DAEBF117495822D5CA");
    setName(bob, "ぼぶ");
    setPreset(alice, "mint1-FFB4CC75DAD0EE96AB17495822D5CA");

    const result = await showDiscoveries(db, alice, [
      { discoveryId: fromCarol, relevance: "あとで会った相手" },
      { discoveryId: fromBob, relevance: "先に会った相手" },
    ]);

    expect(result.ok && result.collection).toEqual({
      viewerAvatar: {
        appearancePresetId: "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
      },
      discoveries: [
        {
          id: fromBob,
          content: { title: "disc_bob の題", summary: "disc_bob の要約" },
          origin: "encounter",
          sourceAvatar: {
            avatarId: bob,
            displayName: "bob",
            appearancePresetId: "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
          },
          relevance: { summary: "先に会った相手" },
        },
        {
          id: fromCarol,
          content: { title: "disc_carol の題", summary: "disc_carol の要約" },
          origin: "encounter",
          sourceAvatar: {
            avatarId: carol,
            displayName: "carol",
            appearancePresetId: "mint1-FAF6FA75DAD0DAEBF117495822D5CA",
          },
          relevance: { summary: "あとで会った相手" },
        },
      ],
    });
  });

  it("相手が先に待っていた側でも、相手の表示名と外見は出会ったときのものにする", async () => {
    const { db, createAvatar, setPreset, setName, meet, addDiscovery } =
      setup();
    const alice = await createAvatar(
      "alice",
      "mint1-93B8EF75DAD0DAEBF117495822D5CA",
    );
    const bob = await createAvatar(
      "bob",
      "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
    );
    const discoveryId = addDiscovery(
      "disc_bob",
      await meet(bob, alice),
      alice,
      bob,
    );
    setPreset(bob, "mint1-FAF6FA75DAD0DAEBF117495822D5CA");
    setName(bob, "ぼぶ");

    const result = await showDiscoveries(db, alice, [
      { discoveryId, relevance: "先に待っていた相手" },
    ]);

    expect(result.ok && result.collection.discoveries[0]).toMatchObject({
      origin: "encounter",
      sourceAvatar: {
        avatarId: bob,
        displayName: "bob",
        appearancePresetId: "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
      },
    });
  });

  it("relevance を保存し、呼び直すと上書きする", async () => {
    const { db, createAvatar, meet, addDiscovery, relevanceOf } = setup();
    const alice = await createAvatar(
      "alice",
      "mint1-93B8EF75DAD0DAEBF117495822D5CA",
    );
    const bob = await createAvatar(
      "bob",
      "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
    );
    const discoveryId = addDiscovery(
      "disc_bob",
      await meet(alice, bob),
      alice,
      bob,
    );

    await showDiscoveries(db, alice, [{ discoveryId, relevance: "1 回目" }]);
    await showDiscoveries(db, alice, [{ discoveryId, relevance: "2 回目" }]);

    expect(relevanceOf(discoveryId)).toBe("2 回目");
  });

  it("ほかの人に持ち帰った発見やない発見があれば not_found にし、何も保存しない", async () => {
    const { db, createAvatar, meet, addDiscovery, relevanceOf } = setup();
    const alice = await createAvatar(
      "alice",
      "mint1-93B8EF75DAD0DAEBF117495822D5CA",
    );
    const bob = await createAvatar(
      "bob",
      "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
    );
    const encounterId = await meet(alice, bob);
    const forAlice = addDiscovery("disc_for_alice", encounterId, alice, bob);
    const forBob = addDiscovery("disc_for_bob", encounterId, bob, alice);

    const result = await showDiscoveries(db, alice, [
      { discoveryId: forAlice, relevance: "自分の発見" },
      { discoveryId: forBob, relevance: "相手の発見" },
      { discoveryId: "disc_missing" as DiscoveryId, relevance: "ない発見" },
    ]);

    expect(result).toMatchObject({ ok: false, reason: "not_found" });
    expect(!result.ok && result.message).toContain(
      "disc_for_bob, disc_missing",
    );
    expect(relevanceOf(forAlice)).toBeNull();
  });

  it("同じ相手の発見が 2 件あれば invalid_input にする", async () => {
    const { db, createAvatar, meet, addDiscovery, relevanceOf } = setup();
    const alice = await createAvatar(
      "alice",
      "mint1-93B8EF75DAD0DAEBF117495822D5CA",
    );
    const bob = await createAvatar(
      "bob",
      "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
    );
    // 発見を見せる前は 24 時間たつまで同じ相手と組まないので (ADR-034)、日を空けて 2 回会ったことにする。
    const firstEncounter = await meet(alice, bob);
    vi.setSystemTime(new Date(Date.now() + 25 * 60 * 60 * 1000));
    const secondEncounter = await meet(alice, bob);
    const first = addDiscovery("disc_1", firstEncounter, alice, bob);
    const second = addDiscovery("disc_2", secondEncounter, alice, bob);

    const result = await showDiscoveries(db, alice, [
      { discoveryId: first, relevance: "1 回目に会ったとき" },
      { discoveryId: second, relevance: "2 回目に会ったとき" },
    ]);

    expect(result).toMatchObject({ ok: false, reason: "invalid_input" });
    expect(!result.ok && result.message).toContain("disc_1, disc_2");
    expect(relevanceOf(first)).toBeNull();
  });

  it("同じ出会いの発見が 2 件あれば invalid_input にする", async () => {
    const { db, createAvatar, meet, addDiscovery } = setup();
    const alice = await createAvatar(
      "alice",
      "mint1-93B8EF75DAD0DAEBF117495822D5CA",
    );
    const bob = await createAvatar(
      "bob",
      "mint1-FFB4CC75DAD0EE96AB17495822D5CA",
    );
    const encounterId = await meet(alice, bob);
    // ADR-014 より前は 1 回の出会いから何件でも送れた。
    const first = addDiscovery("disc_1", encounterId, alice, bob);
    const second = addDiscovery("disc_2", encounterId, alice, bob);

    const result = await showDiscoveries(db, alice, [
      { discoveryId: first, relevance: "1 件目" },
      { discoveryId: second, relevance: "2 件目" },
    ]);

    expect(result).toMatchObject({ ok: false, reason: "invalid_input" });
    expect(!result.ok && result.message).toContain(encounterId);
  });
});
