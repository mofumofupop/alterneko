import type { DiscoveryCollection } from "@alterneko/contracts";
import { portraitPaletteOf } from "../avatar/appearance.ts";

/** 舞台に立つ相手の猫 1 匹と、その猫から持ち帰った発見 */
export type CastMember = {
  /** 猫の配色 */
  readonly presetId: string;
  /** この猫から持ち帰った発見の id。一覧の順 */
  readonly discoveryIds: readonly string[];
};

/**
 * ワールドに立たせる相手の猫を、一覧と同じ順に決める (#112、ADR-033)。
 * 出会った相手も掲示板の書き手も見分けない。同じ猫 (同じ avatarId) は 1 匹にまとめる。
 * 見本には猫がいないので、App の中だけで初期配色の猫として立たせ、見本どうしも 1 匹にまとめる。
 * 相手は 1 人につき発見 1 件 (ADR-014) で、発見は最大 5 件なので、猫も最大 5 匹になる。
 *
 * @example
 * castOnStage(collection).map(({ presetId }) => presetId);
 */
export const castOnStage = (collection: DiscoveryCollection): CastMember[] => {
  const members = new Map<
    string,
    { presetId: string; discoveryIds: string[] }
  >();
  for (const discovery of collection.discoveries) {
    const key =
      discovery.origin === "sample"
        ? "sample"
        : `avatar:${discovery.sourceAvatar.avatarId}`;
    const member = members.get(key) ?? {
      presetId: portraitPaletteOf(discovery),
      discoveryIds: [],
    };
    member.discoveryIds.push(discovery.id);
    members.set(key, member);
  }
  return [...members.values()];
};
