import type { DiscoveryCollection } from "@alterneko/contracts";

type CollectionDiscovery = DiscoveryCollection["discoveries"][number];

/**
 * 発見をだれからどこで聞いたかの見せ方 (ADR-033)。掲示板の画面のデザインはまだないので、仮の文言にしている。
 * `name` は一覧の名前、`origin` は名前の横に添える印、`sender` は詳細の送り主の行。
 * 見本は実在の人の話ではないので、猫の名前の代わりに「見本」と出し、そのことを必ず添える。
 *
 * @example
 * describeSource(discovery).sender; // => "しろ から聞いた発見"
 */
export const describeSource = (discovery: CollectionDiscovery) => {
  switch (discovery.origin) {
    case "encounter":
      return {
        name: discovery.sourceAvatar.displayName,
        origin: null,
        sender: `${discovery.sourceAvatar.displayName} から聞いた発見`,
      };
    case "board":
      return {
        name: discovery.sourceAvatar.displayName,
        origin: "掲示板",
        sender: `${discovery.sourceAvatar.displayName} の話を掲示板で読んだ発見`,
      };
    case "sample":
      return {
        name: "見本",
        origin: "実在の人の話ではありません",
        sender: "掲示板の見本の発見。実在の人の話ではありません",
      };
  }
};
