import { describe, expect, it } from "vitest";
import { AvatarManifestSchema, createPresetIdSchema } from "../src/index.ts";
import manifestJson from "../../../assets/avatars/manifest.json";
import discoveryCollection from "../fixtures/discovery-collection.json";

const manifest = AvatarManifestSchema.parse(manifestJson);
const PresetIdSchema = createPresetIdSchema(manifest);

describe("マニフェスト", () => {
  it("fixture の相手の外見はすべてマニフェストにある", () => {
    for (const { sourceAvatar } of discoveryCollection.discoveries) {
      expect(
        PresetIdSchema.safeParse(sourceAvatar.appearancePresetId).success,
      ).toBe(true);
    }
  });

  it("マニフェストにない presetId は拒否される", () => {
    expect(PresetIdSchema.safeParse("gold-crown").success).toBe(false);
  });

  it("presets の id が重複していると拒否される", () => {
    const duplicated = {
      ...manifestJson,
      presets: [...manifestJson.presets, manifestJson.presets[0]],
    };
    expect(AvatarManifestSchema.safeParse(duplicated).success).toBe(false);
  });
});
