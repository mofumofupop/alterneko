import { describe, expect, it } from "vitest";
import { SAMPLE_APPEARANCE_PRESET_ID } from "../avatar/appearance.ts";
import { fixtureFor } from "../mocks/fixtures.ts";
import { parseCollection } from "../tools/host.ts";
import { castOnStage } from "./cast.ts";

const collectionOf = (fixture: unknown) => {
  const result = parseCollection(fixture);
  if (!result.ok) throw new Error(result.reason);
  return result.collection;
};

describe("ワールドに立たせる相手の猫", () => {
  it("出会った相手を全員、一覧の順に、発見 1 件につき 1 匹立たせる", () => {
    const collection = collectionOf(fixtureFor("five"));
    expect(castOnStage(collection)).toEqual(
      collection.discoveries.map((discovery) => ({
        presetId:
          discovery.origin === "sample"
            ? SAMPLE_APPEARANCE_PRESET_ID
            : discovery.sourceAvatar.appearancePresetId,
        discoveryIds: [discovery.id],
      })),
    );
  });

  it("掲示板の書き手と見本の猫も立たせ、見本は初期配色にする", () => {
    const collection = collectionOf(fixtureFor("board"));
    const cast = castOnStage(collection);
    expect(cast.map(({ discoveryIds }) => discoveryIds)).toEqual(
      collection.discoveries.map(({ id }) => [id]),
    );
    expect(cast.at(-1)?.presetId).toBe(SAMPLE_APPEARANCE_PRESET_ID);
  });

  it("同じ掲示板の書き手と、見本どうしは 1 匹にまとめ、その猫に発見を全部つなぐ", () => {
    const board = collectionOf(fixtureFor("board"));
    const [, written, sample] = board.discoveries;
    if (written?.origin !== "board" || sample?.origin !== "sample") {
      throw new Error("board の fixture の並びが変わった");
    }
    // id は DiscoveryIdSchema に通すため、parseCollection を通して作る
    const collection = collectionOf({
      ...board,
      discoveries: [
        written,
        sample,
        { ...written, id: `${written.id}_2` },
        { ...sample, id: `${sample.id}_2` },
      ],
    });
    expect(castOnStage(collection)).toEqual([
      {
        presetId: written.sourceAvatar.appearancePresetId,
        discoveryIds: [written.id, `${written.id}_2`],
      },
      {
        presetId: SAMPLE_APPEARANCE_PRESET_ID,
        discoveryIds: [sample.id, `${sample.id}_2`],
      },
    ]);
  });
});
