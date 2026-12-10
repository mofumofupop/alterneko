import {
  AvatarManifestSchema,
  DiscoveryCollectionSchema,
  DiscoveryReportSchema,
  EncounterSummarySchema,
  MyAvatarSchema,
} from "@alterneko/contracts";
import discoveryCollectionJson from "@alterneko/contracts/fixtures/discovery-collection.json";
import manifestJson from "../../../assets/avatars/manifest.json";

// 本物の実装に置き換えたツールから順にここを使わなくなる。すべて置き換えたらこのファイルを消す。

// 実際の出会いと取り違えないよう、どの結果にもこの一文を付ける (AGENTS.md: 演出と事実のデータは分ける)。
export const DUMMY_NOTICE =
  "これは開発用のダミーデータです。実際に起きた出会いや発見ではありません。";

export const dummyText = (body: string) => [
  { type: "text" as const, text: `${DUMMY_NOTICE}\n\n${body}` },
];

export const manifest = AvatarManifestSchema.parse(manifestJson);
const collection = DiscoveryCollectionSchema.parse(discoveryCollectionJson);

export const myAvatar = MyAvatarSchema.parse({
  avatarId: "av_mike",
  displayName: "みけ",
  presetId: "blue-glasses",
  publicBio: "",
  revision: 0,
});
const me = { avatarId: myAvatar.avatarId, displayName: myAvatar.displayName };
const shiro = { avatarId: "av_shiro", displayName: "しろ" };
const yuki = { avatarId: "av_yuki", displayName: "ゆき" };

export const waitingEncounter = EncounterSummarySchema.parse({
  encounterId: "enc_003",
  status: "waiting",
  participants: [me],
  startedAt: "2026-12-10T12:00:00Z",
});
export const encounters = new Map(
  [
    {
      encounterId: "enc_001",
      status: "completed",
      participants: [me, shiro],
      turnCount: 6,
      startedAt: "2026-12-10T10:00:00Z",
      endedAt: "2026-12-10T10:04:00Z",
      discoveriesSubmitted: true,
    },
    {
      encounterId: "enc_002",
      status: "completed",
      participants: [me, yuki],
      turnCount: 4,
      startedAt: "2026-12-10T11:00:00Z",
      endedAt: "2026-12-10T11:03:00Z",
      discoveriesSubmitted: true,
    },
    waitingEncounter,
    {
      encounterId: "enc_004",
      status: "active",
      participants: [me, shiro],
      turnCount: 2,
      startedAt: "2026-12-10T12:10:00Z",
    },
    {
      encounterId: "enc_005",
      status: "failed",
      participants: [me, yuki],
      turnCount: 3,
      startedAt: "2026-12-10T12:20:00Z",
      endedAt: "2026-12-10T12:22:00Z",
      failureReason: "conversation_broken",
    },
  ].map((summary) => {
    const parsed = EncounterSummarySchema.parse(summary);
    return [parsed.encounterId, parsed] as const;
  }),
);

// discovery-collection.json の発見を、閲覧者 (みけ) が enc_001 と enc_002 で持ち帰ったことにする。
export const report = DiscoveryReportSchema.parse({
  viewerAvatarId: myAvatar.avatarId,
  discoveries: collection.discoveries.map((item, index) => ({
    id: item.id,
    encounterId: index === 0 ? "enc_001" : "enc_002",
    forAvatarId: myAvatar.avatarId,
    ...item.content,
    sourceAvatarId: item.sourceAvatar.avatarId,
    evidenceEventIds: [`evt_00${index + 1}`],
    verification: "unverified",
    createdAt: "2026-12-10T10:04:00Z",
  })),
});
export const collectionItems = new Map(
  collection.discoveries.map((item) => [item.id, item] as const),
);
