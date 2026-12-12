import { describe, expect, it } from "vitest";
import { AvatarManifestSchema, createPresetIdSchema } from "../src/index.ts";
import manifestJson from "../../../assets/avatars/manifest.json";
import discoveryCollectionBoard from "../fixtures/discovery-collection-board.json";
import discoveryCollection from "../fixtures/discovery-collection.json";
import discoveryCollectionFive from "../fixtures/discovery-collection-five.json";
import discoveryCollectionSingle from "../fixtures/discovery-collection-single.json";

const manifest = AvatarManifestSchema.parse(manifestJson);
const PresetIdSchema = createPresetIdSchema(manifest);

describe("マニフェスト", () => {
  it.each([
    { name: "discovery-collection", collection: discoveryCollection },
    {
      name: "discovery-collection-single",
      collection: discoveryCollectionSingle,
    },
    { name: "discovery-collection-five", collection: discoveryCollectionFive },
    {
      name: "discovery-collection-board",
      collection: discoveryCollectionBoard,
    },
  ])("$name の本人と相手の外見はすべてマニフェストにある", ({ collection }) => {
    // 見本には猫がいないので、外見もない (ADR-033)。
    const presetIds = [
      collection.viewerAvatar.appearancePresetId,
      ...collection.discoveries.flatMap(({ sourceAvatar }) =>
        sourceAvatar === undefined ? [] : [sourceAvatar.appearancePresetId],
      ),
    ];
    for (const presetId of presetIds) {
      expect(PresetIdSchema.safeParse(presetId).success).toBe(true);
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
