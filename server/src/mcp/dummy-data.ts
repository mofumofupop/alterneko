import {
  DiscoveryCollectionSchema,
  MyAvatarSchema,
} from "@alterneko/contracts";
import discoveryCollectionJson from "@alterneko/contracts/fixtures/discovery-collection.json";

// 本物の実装に置き換えたツールから順にここを使わなくなる。すべて置き換えたらこのファイルを消す。

// 実際の出会いと取り違えないよう、どの結果にもこの一文を付ける (AGENTS.md: 演出と事実のデータは分ける)。
export const DUMMY_NOTICE =
  "これは開発用のダミーデータです。実際に起きた出会いや発見ではありません。";

export const dummyText = (body: string) => [
  { type: "text" as const, text: `${DUMMY_NOTICE}\n\n${body}` },
];

const collection = DiscoveryCollectionSchema.parse(discoveryCollectionJson);

export const myAvatar = MyAvatarSchema.parse({
  avatarId: "av_mike",
  displayName: "みけ",
  presetId: "blue-glasses",
  publicBio: "",
  revision: 0,
});
// show_discoveries (#11 まで) のために、discovery-collection.json の発見を閲覧者 (みけ) が持ち帰ったことにする。
export const collectionItems = new Map(
  collection.discoveries.map((item) => [item.id, item] as const),
);
