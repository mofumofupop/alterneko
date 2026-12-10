import * as z from "zod/v4";
import { AvatarPresetIdSchema, PublicAvatarSchema } from "./avatar.ts";
import { DiscoverySchema } from "./discovery.ts";
import { EncounterSummarySchema } from "./encounter.ts";
import { AvatarIdSchema, DiscoveryIdSchema, EncounterIdSchema } from "./ids.ts";

/** get_avatar_options の結果。ホストの LLM が label を読んで外見を選ぶ */
export const AvatarOptionsSchema = z.strictObject({
  presets: z.array(
    z.strictObject({ id: AvatarPresetIdSchema, label: z.string().min(1) }),
  ),
});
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

/** ホストの LLM が書いた、発見と閲覧者の関係。事実ではなく閲覧者の AI の解釈 */
const RelevanceSummarySchema = z.string().min(1).max(200);

const hasUniqueIds = (ids: string[]) => new Set(ids).size === ids.length;

/**
 * show_discoveries の結果で、MCP App が表示する発見の一覧。
 * 発見の事実 (`content` と `sourceAvatar`) と、ホストの LLM の解釈 (`relevance`) を分けて持つ。
 *
 * @example
 * const { discoveries } = DiscoveryCollectionSchema.parse(result.structuredContent);
 */
export const DiscoveryCollectionSchema = z.strictObject({
  discoveries: z
    .array(
      z.strictObject({
        id: DiscoveryIdSchema,
        content: DiscoverySchema.pick({ title: true, summary: true }),
        /** 外見を決めるものだけを入れる。publicBio などのプロフィールは入れない */
        sourceAvatar: z.strictObject({
          avatarId: AvatarIdSchema,
          appearancePresetId: AvatarPresetIdSchema,
        }),
        relevance: z.strictObject({ summary: RelevanceSummarySchema }),
      }),
    )
    .min(1)
    .refine((items) => hasUniqueIds(items.map((item) => item.id)), {
      message: "発見の id が重複している",
    }),
});
export type DiscoveryCollection = z.infer<typeof DiscoveryCollectionSchema>;

/** show_discoveries の `_meta.ui.resourceUri`。A が apps/mcp-app でビルドした HTML をこの URI で返す */
export const DISCOVERIES_APP_URI = "ui://alterneko/discoveries";

// どの引数にも ownerId を入れない。閲覧者はサーバーが認証の文脈から決める。
const NoArgumentsSchema = z.strictObject({});

/**
 * MCP のツールごとの引数と結果 (`structuredContent`) のスキーマ。
 * どのツールもホストの LLM だけが呼ぶ。App は show_discoveries の結果を読むだけで、ツールを呼ばない。
 * 失敗したときは `isError: true` の結果のテキストに ContractError の JSON を入れる。
 *
 * @example
 * const { input, output } = toolContracts.show_discoveries;
 * const collection = output.parse(result.structuredContent);
 */
export const toolContracts = {
  get_avatar_options: {
    input: NoArgumentsSchema,
    output: AvatarOptionsSchema,
  },
  get_my_avatar: {
    input: NoArgumentsSchema,
    output: MyAvatarSchema,
  },
  update_avatar: {
    input: z.strictObject({
      presetId: AvatarPresetIdSchema,
      /** 最後に読んだ revision。保存されている revision と違えば revision_conflict を返す */
      expectedRevision: z.number().int().nonnegative(),
    }),
    output: MyAvatarSchema,
  },
  start_encounter: {
    input: NoArgumentsSchema,
    output: EncounterSummarySchema,
  },
  get_encounter: {
    input: z.strictObject({ encounterId: EncounterIdSchema }),
    output: EncounterSummarySchema,
  },
  get_discoveries: {
    input: z.strictObject({ encounterId: EncounterIdSchema.optional() }),
    output: DiscoveryReportSchema,
  },
  show_discoveries: {
    input: z.strictObject({
      items: z
        .array(
          z.strictObject({
            /** 閲覧者に持ち帰った発見でなければ not_found を返す */
            discoveryId: DiscoveryIdSchema,
            relevance: RelevanceSummarySchema,
          }),
        )
        .min(1)
        .refine(
          (items) => hasUniqueIds(items.map((item) => item.discoveryId)),
          { message: "discoveryId が重複している" },
        ),
    }),
    output: DiscoveryCollectionSchema,
  },
} as const satisfies Record<string, { input: z.ZodType; output: z.ZodType }>;
export type ToolName = keyof typeof toolContracts;
