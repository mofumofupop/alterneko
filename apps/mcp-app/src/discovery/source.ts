import type { DiscoveryCollection } from "@alterneko/contracts";

type CollectionDiscovery = DiscoveryCollection["discoveries"][number];

/**
 * 発見をだれからどこで聞いたかの見せ方 (ADR-033)。掲示板の画面のデザインはまだないので、仮の文言にしている。
 * `name` は一覧の名前、`origin` は名前の横に添える印、`sender` は詳細の送り主の行。
 * 見本には猫がいないので、猫の名前の代わりに「貼り紙」と出し、ほかの掲示板の発見と同じ形で見せる (#115)。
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
        name: "貼り紙",
        origin: "掲示板",
        sender: "掲示板の貼り紙で読んだ発見",
      };
  }
};
