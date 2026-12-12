import { AvatarPresetIdSchema } from "@alterneko/contracts";
import * as z from "zod/v4";

/**
 * preview_avatar の structuredContent (#117 で決める形)。
 * appearancePresetId は、提案した配色を ADR-040 の `mint1-…` で表したもの。保存はされていない。
 *
 * TODO(#117): contracts に AvatarPreviewSchema が入ったら、それを import してこのファイルを消す。
 * A は contracts にだけ依存する (AGENTS.md) ので、ここに置くのは #117 が入るまでの仮の写し。
 */
export const AvatarPreviewSchema = z.strictObject({
  kind: z.literal("avatar-preview"),
  appearancePresetId: AvatarPresetIdSchema,
});
export type AvatarPreview = z.infer<typeof AvatarPreviewSchema>;
