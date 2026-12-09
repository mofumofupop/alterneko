import * as z from "zod/v4";

export const AvatarPresetSchema = z.strictObject({
  baseModelId: z.string().min(1),
  variantId: z.string().min(1),
  colorId: z.string().min(1),
  accessoryIds: z.array(z.string().min(1)),
});
export type AvatarPreset = z.infer<typeof AvatarPresetSchema>;

/** Server-only. `ownerId` is the internal auth ID and must never reach another user or the MCP App. */
export const InternalAvatarSchema = z.strictObject({
  avatarId: z.string().min(1),
  ownerId: z.string().min(1),
  displayName: z.string().min(1),
  avatarPreset: AvatarPresetSchema,
  publicBio: z.string(),
  revision: z.number().int().nonnegative(),
});
export type InternalAvatar = z.infer<typeof InternalAvatarSchema>;

export const PublicAvatarSchema = InternalAvatarSchema.omit({ ownerId: true });
export type PublicAvatar = z.infer<typeof PublicAvatarSchema>;
