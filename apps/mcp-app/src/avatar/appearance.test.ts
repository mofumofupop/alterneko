import { DiscoveryCollectionSchema } from "@alterneko/contracts";
import { expect, it } from "vitest";
import boardJson from "../../../../packages/contracts/fixtures/discovery-collection-board.json";
import { portraitPaletteOf, resolveAppearance } from "./appearance.ts";

it("用意した貼り紙も含めて、どの発見のアイコンにも猫の顔を出せる (#115)", () => {
  const { discoveries } = DiscoveryCollectionSchema.parse(boardJson);
  expect(discoveries.some(({ origin }) => origin === "sample")).toBe(true);
  for (const discovery of discoveries) {
    const { known, vrmUrl } = resolveAppearance(portraitPaletteOf(discovery), {
      baseUrl: new URL("https://example.com/"),
      vrmOverride: null,
      motionsOverride: null,
      motionsDisabled: false,
    });
    expect(known).toBe(true);
    expect(vrmUrl).not.toBeNull();
  }
});
