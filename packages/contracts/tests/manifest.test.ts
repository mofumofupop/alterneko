import { describe, expect, it } from "vitest";
import {
  AvatarManifestSchema,
  createAvatarPresetSchema,
} from "../src/index.ts";
import manifestJson from "../../../assets/avatars/manifest.json";
import happyPath from "../fixtures/happy-path.json";

const manifest = AvatarManifestSchema.parse(manifestJson);
const PresetSchema = createAvatarPresetSchema(manifest);

const issuePaths = (input: unknown) => {
  const result = PresetSchema.safeParse(input);
  return result.success ? [] : result.error.issues.map((issue) => issue.path);
};

const validPreset = {
  baseModelId: "default-v1",
  variantId: "classic",
  colorId: "blue",
  accessoryIds: ["glasses"],
};

describe("マニフェスト", () => {
  it("fixture のアバターの外見はすべてマニフェストで許可されている", () => {
    for (const avatar of happyPath.avatars) {
      const { avatarId: _, displayName: __, ...preset } = avatar;
      expect(issuePaths(preset)).toEqual([]);
    }
  });

  it("baseModels の id が重複していると拒否される", () => {
    const duplicated = {
      ...manifestJson,
      baseModels: [...manifestJson.baseModels, manifestJson.baseModels[0]],
    };
    expect(AvatarManifestSchema.safeParse(duplicated).success).toBe(false);
  });
});

describe("プリセットの検証", () => {
  it.each([
    {
      name: "マニフェストにない素体",
      preset: { ...validPreset, baseModelId: "unknown" },
      paths: [["baseModelId"]],
    },
    {
      name: "その素体にない variant",
      preset: { ...validPreset, variantId: "unknown" },
      paths: [["variantId"]],
    },
    {
      name: "その素体にない色",
      preset: { ...validPreset, colorId: "unknown" },
      paths: [["colorId"]],
    },
    {
      name: "その素体にないアクセサリー",
      preset: { ...validPreset, accessoryIds: ["glasses", "unknown"] },
      paths: [["accessoryIds", 1]],
    },
  ])("$name は拒否される", ({ preset, paths }) => {
    expect(issuePaths(preset)).toEqual(paths);
  });
});
