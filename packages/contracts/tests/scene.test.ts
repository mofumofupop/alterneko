import { describe, expect, it } from "vitest";
import { EncounterSceneSchema, InternalAvatarSchema } from "../src/index.ts";
import active from "../fixtures/active.json";
import failed from "../fixtures/failed.json";
import happyPathShiro from "../fixtures/happy-path-shiro.json";
import happyPath from "../fixtures/happy-path.json";
import invalidReference from "../fixtures/invalid-reference.json";
import noDiscovery from "../fixtures/no-discovery.json";
import waiting from "../fixtures/waiting.json";

// テストごとに壊すので、fixture を直接書き換えないよう複製を渡す。
const happyPathCopy = (): any => JSON.parse(JSON.stringify(happyPath));

const issuePaths = (input: unknown) => {
  const result = EncounterSceneSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path);
};

describe("fixture", () => {
  it("happy-path は通る", () => {
    expect(EncounterSceneSchema.safeParse(happyPath).success).toBe(true);
  });

  it("no-discovery は発見が空のまま通る", () => {
    const scene = EncounterSceneSchema.parse(noDiscovery);
    expect(scene.status).toBe("completed");
    expect(scene.discoveries).toEqual([]);
  });

  it.each([
    { name: "waiting", fixture: waiting, status: "waiting" },
    { name: "active", fixture: active, status: "active" },
    { name: "failed", fixture: failed, status: "failed" },
  ])("$name は通る", ({ fixture, status }) => {
    expect(EncounterSceneSchema.parse(fixture).status).toBe(status);
  });

  it("happy-path を av_shiro から見ると、みけ向けの発見とその discovery.found が入らない", () => {
    const scene = EncounterSceneSchema.parse(happyPathShiro);
    expect(scene.viewerAvatarId).toBe("av_shiro");
    expect(scene.discoveries).toEqual([]);
    expect(scene.events.map((event) => event.type)).not.toContain(
      "discovery.found",
    );
  });

  it("invalid-reference は存在しない参照の 3 か所で拒否される", () => {
    expect(issuePaths(invalidReference)).toEqual([
      ["events", 3, "payload", "discoveryId"],
      ["discoveries", 0, "sourceAvatarId"],
      ["discoveries", 0, "evidenceEventIds", 0],
    ]);
  });
});

describe("参照と順番の検証", () => {
  it.each([
    {
      name: "閲覧者が avatars にいない",
      breakScene: (scene: any) => {
        scene.viewerAvatarId = "av_nobody";
      },
      path: ["viewerAvatarId"],
    },
    {
      name: "avatarId が重複している",
      breakScene: (scene: any) => {
        scene.avatars.push({ ...scene.avatars[0] });
      },
      path: ["avatars"],
    },
    {
      name: "別の出会いのイベントが混ざっている",
      breakScene: (scene: any) => {
        scene.events[1].encounterId = "enc_other";
      },
      path: ["events", 1, "encounterId"],
    },
    {
      name: "actorAvatarId が avatars にいない",
      breakScene: (scene: any) => {
        scene.events[0].actorAvatarId = "av_nobody";
      },
      path: ["events", 0, "actorAvatarId"],
    },
    {
      name: "targetAvatarId が avatars にいない",
      breakScene: (scene: any) => {
        scene.events[0].targetAvatarId = "av_nobody";
      },
      path: ["events", 0, "targetAvatarId"],
    },
    {
      name: "sequence が前のイベントと同じ",
      breakScene: (scene: any) => {
        scene.events[2].sequence = scene.events[1].sequence;
      },
      path: ["events", 2, "sequence"],
    },
    {
      name: "イベントの id が重複している",
      breakScene: (scene: any) => {
        scene.events[4].id = scene.events[0].id;
      },
      path: ["events"],
    },
    {
      name: "根拠が発言ではないイベントを指している",
      breakScene: (scene: any) => {
        scene.discoveries[0].evidenceEventIds = ["evt_001"];
      },
      path: ["discoveries", 0, "evidenceEventIds", 0],
    },
    {
      name: "根拠の発言者が発見の出所と違う",
      breakScene: (scene: any) => {
        // evt_002 は閲覧者 (av_mike) の発言で、出所の av_shiro の発言ではない
        scene.discoveries[0].evidenceEventIds = ["evt_002"];
      },
      path: ["discoveries", 0, "evidenceEventIds", 0],
    },
    {
      name: "failed なのに failureReason がない",
      breakScene: (scene: any) => {
        scene.status = "failed";
      },
      path: ["failureReason"],
    },
    {
      name: "completed なのに failureReason がある",
      breakScene: (scene: any) => {
        scene.failureReason = "timeout";
      },
      path: ["failureReason"],
    },
    {
      name: "発見の id が重複している",
      breakScene: (scene: any) => {
        scene.discoveries.push({ ...scene.discoveries[0] });
      },
      path: ["discoveries"],
    },
  ])("$name", ({ breakScene, path }) => {
    const scene = happyPathCopy();
    breakScene(scene);
    expect(issuePaths(scene)).toEqual([path]);
  });

  it("sequence が前のイベントより大きければ連番でなくても通る", () => {
    const scene = happyPathCopy();
    scene.events[4].sequence = 10;
    expect(issuePaths(scene)).toEqual([]);
  });
});

describe("形の検証", () => {
  it("接頭辞の違う ID は拒否される", () => {
    const scene = happyPathCopy();
    scene.avatars[0].avatarId = "evt_mike";
    expect(issuePaths(scene)).toContainEqual(["avatars", 0, "avatarId"]);
  });

  it("Scene のアバターに ownerId を混ぜると拒否される", () => {
    const scene = happyPathCopy();
    scene.avatars[0].ownerId = "user-123";
    expect(EncounterSceneSchema.safeParse(scene).success).toBe(false);
  });

  it("type と payload の組み合わせが合わないイベントは拒否される", () => {
    const scene = happyPathCopy();
    scene.events[1].payload = { discoveryId: "disc_001" };
    expect(issuePaths(scene)).toContainEqual(["events", 1, "payload", "text"]);
  });

  it("時刻はオフセット付きだと拒否される", () => {
    const scene = happyPathCopy();
    scene.events[0].createdAt = "2026-12-10T19:00:01+09:00";
    expect(issuePaths(scene)).toEqual([["events", 0, "createdAt"]]);
  });

  it.each([
    {
      name: "発言は 2000 文字まで",
      setLength: (scene: any, length: number) => {
        scene.events[1].payload.text = "あ".repeat(length);
      },
      limit: 2000,
      path: ["events", 1, "payload", "text"],
    },
    {
      name: "displayName は 32 文字まで",
      setLength: (scene: any, length: number) => {
        scene.avatars[0].displayName = "あ".repeat(length);
      },
      limit: 32,
      path: ["avatars", 0, "displayName"],
    },
    {
      name: "発見の title は 60 文字まで",
      setLength: (scene: any, length: number) => {
        scene.discoveries[0].title = "あ".repeat(length);
      },
      limit: 60,
      path: ["discoveries", 0, "title"],
    },
  ])("$name", ({ setLength, limit, path }) => {
    const atLimit = happyPathCopy();
    setLength(atLimit, limit);
    expect(issuePaths(atLimit)).toEqual([]);

    const overLimit = happyPathCopy();
    setLength(overLimit, limit + 1);
    expect(issuePaths(overLimit)).toEqual([path]);
  });

  it("発言の act は知らない値でも通る", () => {
    const scene = happyPathCopy();
    scene.events[1].payload.act = "something_new";
    expect(issuePaths(scene)).toEqual([]);
  });

  it("InternalAvatar は ownerId がないと拒否される", () => {
    const result = InternalAvatarSchema.safeParse({
      avatarId: "av_mike",
      displayName: "みけ",
      avatarPreset: {
        baseModelId: "default-v1",
        variantId: "classic",
        colorId: "blue",
        accessoryIds: [],
      },
      publicBio: "",
      revision: 0,
    });
    expect(result.success).toBe(false);
  });
});
