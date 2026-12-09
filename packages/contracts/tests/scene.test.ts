import { describe, expect, it } from "vitest";
import { EncounterSceneSchema, InternalAvatarSchema } from "../src/index.ts";
import happyPath from "../fixtures/happy-path.json";
import invalidReference from "../fixtures/invalid-reference.json";
import noDiscovery from "../fixtures/no-discovery.json";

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
