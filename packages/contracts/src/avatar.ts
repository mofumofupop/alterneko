import { AvatarPartsSchema } from "./manifest.ts";
import * as z from "zod/v4";
import { AvatarIdSchema, OwnerIdSchema } from "./ids.ts";

/** 発見画面に渡す配色の保存値。過去の応答も読めるよう列の長さだけを検証する。 */
export const AvatarPresetIdSchema = z.string().min(1).max(64);

/** ほかのユーザーにも見えるので、前後の空白を落とし、制御文字と見えない書式の文字 (Unicode の Cc と Cf) を通さない */
export const DisplayNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(32)
  .refine((value) => !/[\p{Cc}\p{Cf}]/u.test(value), {
    message: "制御文字や見えない文字は使えない",
  });

/** サーバーだけが持つ。`ownerId` は内部の認証 ID なので、ほかのユーザーや MCP App に渡してはいけない。 */
export const InternalAvatarSchema = z.strictObject({
  avatarId: AvatarIdSchema,
  ownerId: OwnerIdSchema,
  displayName: DisplayNameSchema,
  parts: AvatarPartsSchema,
  /** 本人が公開を選んだ内容だけを入れる。会話の履歴から勝手に作らない。 */
  publicBio: z.string().max(500),
  revision: z.number().int().nonnegative(),
});
export type InternalAvatar = z.infer<typeof InternalAvatarSchema>;

export const PublicAvatarSchema = InternalAvatarSchema.omit({ ownerId: true });
export type PublicAvatar = z.infer<typeof PublicAvatarSchema>;
