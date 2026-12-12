import {
  DISCOVERY_COLLECTION_LIMIT,
  type DiscoveryCollection,
} from "@alterneko/contracts";

type CollectionDiscovery = DiscoveryCollection["discoveries"][number];
/** 出会った相手の発見。contracts では掲示板と同じ枝 (origin が encounter か board) なので、origin で絞る */
type EncounterDiscovery = Extract<
  CollectionDiscovery,
  { sourceAvatar: unknown }
> & { origin: "encounter" };

/**
 * ワールドに立たせる相手の猫の発見。出会った相手だけを、出会った順に選ぶ。
 * 掲示板で読んだ猫には会っていない (ADR-033) し、見本には猫がいないので、立たせない。
 *
 * @example
 * partnersOnStage(collection).map((discovery) => discovery.sourceAvatar.displayName);
 */
export const partnersOnStage = (
  collection: DiscoveryCollection,
): EncounterDiscovery[] =>
  collection.discoveries
    .filter(
      (discovery): discovery is EncounterDiscovery =>
        discovery.origin === "encounter",
    )
    .slice(0, DISCOVERY_COLLECTION_LIMIT);
