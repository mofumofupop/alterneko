import { describe, expect, it } from "vitest";
import { paletteId, readPalette, AvatarManifestSchema } from "../src/index.ts";
import manifestJson from "../../../assets/avatars/manifest.json";
import discoveryCollectionBoard from "../fixtures/discovery-collection-board.json";
import discoveryCollection from "../fixtures/discovery-collection.json";
import discoveryCollectionFive from "../fixtures/discovery-collection-five.json";
import discoveryCollectionSingle from "../fixtures/discovery-collection-single.json";

const manifest = AvatarManifestSchema.parse(manifestJson);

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
  ])("$name の本人と相手の外見はすべて5色に戻せる", ({ collection }) => {
    // 見本には猫がいないので、外見もない (ADR-033)。
    const presetIds = [
      collection.viewerAvatar.appearancePresetId,
      ...collection.discoveries.flatMap(({ sourceAvatar }) =>
        sourceAvatar === undefined ? [] : [sourceAvatar.appearancePresetId],
      ),
    ];
    for (const presetId of presetIds) {
      expect(readPalette(presetId)).toBeDefined();
    }
  });
});

it("配色を出会いの記録に収まるIDにし、5色を復元する", () => {
  const parts = {
    ...manifest.defaults,
    iris: "#0AB3FF",
    accent: "#119988",
  };
  const id = paletteId(parts);
  expect(id.length).toBeLessThanOrEqual(64);
  expect(readPalette(id)).toEqual(parts);
  expect(readPalette(id + "0")).toBeUndefined();
  expect(readPalette("mint1-" + "Z".repeat(30))).toBeUndefined();
});
