import * as z from "zod/v4";
import { AvatarIdSchema, OwnerIdSchema } from "./ids.ts";

/** 外見の選択。どの ID の組み合わせが使えるかは AvatarManifest で決める。 */
export const AvatarPresetSchema = z.strictObject({
  baseModelId: z.string().min(1),
  variantId: z.string().min(1),
  colorId: z.string().min(1),
  accessoryIds: z.array(z.string().min(1)),
});
export type AvatarPreset = z.infer<typeof AvatarPresetSchema>;

/** サーバーだけが持つ。`ownerId` は内部の認証 ID なので、ほかのユーザーや MCP App に渡してはいけない。 */
export const InternalAvatarSchema = z.strictObject({
  avatarId: AvatarIdSchema,
  ownerId: OwnerIdSchema,
  displayName: z.string().min(1),
  avatarPreset: AvatarPresetSchema,
  /** 本人が公開を選んだ内容だけを入れる。会話の履歴から勝手に作らない。 */
  publicBio: z.string(),
  revision: z.number().int().nonnegative(),
});
export type InternalAvatar = z.infer<typeof InternalAvatarSchema>;

export const PublicAvatarSchema = InternalAvatarSchema.omit({ ownerId: true });
export type PublicAvatar = z.infer<typeof PublicAvatarSchema>;
