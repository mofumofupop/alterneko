import * as z from "zod/v4";
import { AvatarPresetSchema, DisplayNameSchema } from "./avatar.ts";
import { DiscoverySchema } from "./discovery.ts";
import { EncounterStatusSchema, findFailureReasonIssues } from "./encounter.ts";
import { EncounterFailureReasonSchema } from "./errors.ts";
import { WorldEventSchema } from "./event.ts";
import { AvatarIdSchema, EncounterIdSchema } from "./ids.ts";

// 閲覧者本人に持ち帰る発見だけを入れるので、encounterId と forAvatarId は Scene の値と同じになり省く。
const SceneDiscoverySchema = DiscoverySchema.omit({
  encounterId: true,
  forAvatarId: true,
});
export type SceneDiscovery = z.infer<typeof SceneDiscoverySchema>;

const SceneAvatarSchema = z.strictObject({
  avatarId: AvatarIdSchema,
  displayName: DisplayNameSchema,
  ...AvatarPresetSchema.shape,
});
export type SceneAvatar = z.infer<typeof SceneAvatarSchema>;

const SceneShapeSchema = z.strictObject({
  schemaVersion: z.literal("1.0"),
  encounterId: EncounterIdSchema,
  /**
   * だれのために組み立てたか。discoveries はこのアバター向けのものだけが入る。
   * ほかの参加者向けの発見の discovery.found イベントも入れない。
   */
  viewerAvatarId: AvatarIdSchema,
  status: EncounterStatusSchema,
  /** failed のときだけ入れる */
  failureReason: EncounterFailureReasonSchema.optional(),
  scene: z.strictObject({ environmentId: z.string().min(1) }),
  avatars: z.array(SceneAvatarSchema),
  events: z.array(WorldEventSchema),
  discoveries: z.array(SceneDiscoverySchema),
});

type SceneShape = z.infer<typeof SceneShapeSchema>;
type Issue = { path: PropertyKey[]; message: string };

const duplicates = <T>(values: readonly T[]) =>
  values.filter((value, index) => values.indexOf(value) !== index);

// zod の形の検証では分からない、Scene の中の ID の参照と順番の整合性を調べる。
const findReferenceIssues = (scene: SceneShape): Issue[] => {
  const avatarIds = new Set(scene.avatars.map((avatar) => avatar.avatarId));
  const discoveryIds = new Set(scene.discoveries.map((d) => d.id));
  const messageActorByEventId = new Map(
    scene.events
      .filter((event) => event.type === "message.exchanged")
      .map((event) => [event.id, event.actorAvatarId]),
  );

  const avatarIssues = duplicates(
    scene.avatars.map((avatar) => avatar.avatarId),
  ).map((id) => ({
    path: ["avatars"],
    message: `avatarId が重複している: ${id}`,
  }));

  const viewerIssues = avatarIds.has(scene.viewerAvatarId)
    ? []
    : [{ path: ["viewerAvatarId"], message: "閲覧者が avatars にいない" }];

  const eventIdIssues = duplicates(scene.events.map((event) => event.id)).map(
    (id) => ({
      path: ["events"],
      message: `イベントの id が重複している: ${id}`,
    }),
  );

  const eventIssues = scene.events.flatMap((event, index): Issue[] => [
    ...(event.encounterId === scene.encounterId
      ? []
      : [
          {
            path: ["events", index, "encounterId"],
            message: "別の出会いのイベントが入っている",
          },
        ]),
    ...(avatarIds.has(event.actorAvatarId)
      ? []
      : [
          {
            path: ["events", index, "actorAvatarId"],
            message: "actorAvatarId が avatars にいない",
          },
        ]),
    ...(event.targetAvatarId === undefined ||
    avatarIds.has(event.targetAvatarId)
      ? []
      : [
          {
            path: ["events", index, "targetAvatarId"],
            message: "targetAvatarId が avatars にいない",
          },
        ]),
    ...(index > 0 && scene.events[index - 1]!.sequence >= event.sequence
      ? [
          {
            path: ["events", index, "sequence"],
            message: "sequence が前のイベントより大きくない",
          },
        ]
      : []),
    ...(event.type === "discovery.found" &&
    !discoveryIds.has(event.payload.discoveryId)
      ? [
          {
            path: ["events", index, "payload", "discoveryId"],
            message: "discoveryId が discoveries にない",
          },
        ]
      : []),
  ]);

  const discoveryIdIssues = duplicates(scene.discoveries.map((d) => d.id)).map(
    (id) => ({
      path: ["discoveries"],
      message: `発見の id が重複している: ${id}`,
    }),
  );

  const discoveryIssues = scene.discoveries.flatMap(
    (discovery, index): Issue[] => [
      ...(avatarIds.has(discovery.sourceAvatarId)
        ? []
        : [
            {
              path: ["discoveries", index, "sourceAvatarId"],
              message: "sourceAvatarId が avatars にいない",
            },
          ]),
      ...discovery.evidenceEventIds.flatMap(
        (eventId, evidenceIndex): Issue[] => {
          const path = [
            "discoveries",
            index,
            "evidenceEventIds",
            evidenceIndex,
          ];
          const actorAvatarId = messageActorByEventId.get(eventId);
          if (actorAvatarId === undefined) {
            return [
              {
                path,
                message: `根拠が同じ出会いの発言イベントにない: ${eventId}`,
              },
            ];
          }
          // 出所の相手と根拠の発言者が違うと、自分の発言を相手から得た発見として見せられてしまう
          return actorAvatarId === discovery.sourceAvatarId
            ? []
            : [
                {
                  path,
                  message: `根拠の発言者が sourceAvatarId と違う: ${eventId}`,
                },
              ];
        },
      ),
    ],
  );

  return [
    ...findFailureReasonIssues(scene),
    ...avatarIssues,
    ...viewerIssues,
    ...eventIdIssues,
    ...eventIssues,
    ...discoveryIdIssues,
    ...discoveryIssues,
  ];
};

/**
 * MCP App が 1 回の出会いを再生するためのデータ。サーバーが閲覧者ごとに組み立てる。
 *
 * 形に加えて、ID の参照 (イベントの参加者、発見の出所と根拠) と sequence の順番も検証する。
 * 発見の根拠は、sourceAvatarId が公開した発言 (message.exchanged) でなければならない。
 * waiting のあいだは avatars に閲覧者だけが入り、events は空になる。
 *
 * @example
 * const scene = EncounterSceneSchema.parse(await response.json());
 */
export const EncounterSceneSchema = SceneShapeSchema.superRefine(
  (scene, ctx) => {
    for (const issue of findReferenceIssues(scene)) {
      ctx.addIssue({ code: "custom", input: scene, ...issue });
    }
  },
);
export type EncounterScene = z.infer<typeof EncounterSceneSchema>;
