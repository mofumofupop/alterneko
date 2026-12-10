import * as z from "zod/v4";
import { AvatarPresetSchema, PublicAvatarSchema } from "./avatar.ts";
import { DiscoverySchema } from "./discovery.ts";
import { EncounterSummarySchema } from "./encounter.ts";
import { AvatarIdSchema, EncounterIdSchema } from "./ids.ts";
import { AvatarManifestSchema } from "./manifest.ts";
import { EncounterSceneSchema } from "./scene.ts";

/** 選べる外見の一覧。A の決定を待つあいだは AvatarManifest をそのまま使う仮の形 */
export const AvatarOptionsSchema = AvatarManifestSchema;
export type AvatarOptions = z.infer<typeof AvatarOptionsSchema>;

/** 閲覧者本人のアバター。ownerId は入らない */
export const MyAvatarSchema = PublicAvatarSchema;
export type MyAvatar = z.infer<typeof MyAvatarSchema>;

/** get_discoveries の結果。閲覧者に持ち帰った発見だけが入る */
export const DiscoveryReportSchema = z
  .strictObject({
    viewerAvatarId: AvatarIdSchema,
    discoveries: z.array(DiscoverySchema),
  })
  .superRefine((report, ctx) => {
    report.discoveries.forEach((discovery, index) => {
      if (discovery.forAvatarId !== report.viewerAvatarId) {
        ctx.addIssue({
          code: "custom",
          input: report,
          path: ["discoveries", index, "forAvatarId"],
          message: "閲覧者以外に持ち帰った発見が入っている",
        });
      }
    });
  });
export type DiscoveryReport = z.infer<typeof DiscoveryReportSchema>;

// どの引数にも ownerId を入れない。閲覧者はサーバーが認証の文脈から決める。
const NoArgumentsSchema = z.strictObject({});
const EncounterArgumentsSchema = z.strictObject({
  encounterId: EncounterIdSchema,
});

/** MCP Apps の `_meta.ui.visibility` に入れる値。model はホストの LLM、app は MCP App */
type ToolCaller = "model" | "app";

/**
 * MCP のツールごとの、呼ぶ側、引数、結果 (`structuredContent`) のスキーマ。
 * サーバーは registerTool にこのスキーマを渡し、App は結果をこのスキーマで検証する。
 * 失敗したときは `isError: true` の結果のテキストに ContractError の JSON を入れる。
 *
 * @example
 * const { input, output } = toolContracts.get_encounter_scene;
 * const scene = output.parse(result.structuredContent);
 */
export const toolContracts = {
  get_avatar_options: {
    callers: ["model", "app"],
    input: NoArgumentsSchema,
    output: AvatarOptionsSchema,
  },
  get_my_avatar: {
    callers: ["model", "app"],
    input: NoArgumentsSchema,
    output: MyAvatarSchema,
  },
  update_avatar: {
    callers: ["model", "app"],
    input: z.strictObject({
      avatarPreset: AvatarPresetSchema,
      /** 最後に読んだ revision。保存されている revision と違えば revision_conflict を返す */
      expectedRevision: z.number().int().nonnegative(),
    }),
    output: MyAvatarSchema,
  },
  start_encounter: {
    callers: ["model"],
    input: NoArgumentsSchema,
    output: EncounterSummarySchema,
  },
  show_encounter: {
    callers: ["model"],
    input: EncounterArgumentsSchema,
    output: EncounterSceneSchema,
  },
  get_encounter_scene: {
    callers: ["app"],
    input: EncounterArgumentsSchema,
    output: EncounterSceneSchema,
  },
  get_discoveries: {
    callers: ["model"],
    input: z.strictObject({ encounterId: EncounterIdSchema.optional() }),
    output: DiscoveryReportSchema,
  },
} as const satisfies Record<
  string,
  {
    callers: readonly ToolCaller[];
    input: z.ZodType;
    output: z.ZodType;
  }
>;
export type ToolName = keyof typeof toolContracts;
