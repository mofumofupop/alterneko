import * as z from "zod/v4";
import { AvatarIdSchema, OwnerIdSchema } from "./ids.ts";

const PresetValueSchema = z.string().min(1).max(64);

/** 外見の選択。どの ID の組み合わせが使えるかは AvatarManifest で決める。 */
export const AvatarPresetSchema = z.strictObject({
  baseModelId: PresetValueSchema,
  variantId: PresetValueSchema,
  colorId: PresetValueSchema,
  accessoryIds: z.array(PresetValueSchema),
});
export type AvatarPreset = z.infer<typeof AvatarPresetSchema>;

export const DisplayNameSchema = z.string().min(1).max(32);

/** サーバーだけが持つ。`ownerId` は内部の認証 ID なので、ほかのユーザーや MCP App に渡してはいけない。 */
export const InternalAvatarSchema = z.strictObject({
  avatarId: AvatarIdSchema,
  ownerId: OwnerIdSchema,
  displayName: DisplayNameSchema,
  avatarPreset: AvatarPresetSchema,
  /** 本人が公開を選んだ内容だけを入れる。会話の履歴から勝手に作らない。 */
  publicBio: z.string().max(500),
  revision: z.number().int().nonnegative(),
});
export type InternalAvatar = z.infer<typeof InternalAvatarSchema>;

export const PublicAvatarSchema = InternalAvatarSchema.omit({ ownerId: true });
export type PublicAvatar = z.infer<typeof PublicAvatarSchema>;
