import * as z from "zod/v4";

// 接頭辞のあとは英数字、_、- だけを許す。生成方法 (UUID など) はサーバーが決める。
const prefixedId = (prefix: string) =>
  z
    .string()
    .max(64)
    .regex(new RegExp(`^${prefix}_[A-Za-z0-9_-]+$`));

/** 公開してよいアバターの ID。外見を変えても変わらない。 */
export const AvatarIdSchema = prefixedId("av").brand<"AvatarId">();
export type AvatarId = z.infer<typeof AvatarIdSchema>;

export const EncounterIdSchema = prefixedId("enc").brand<"EncounterId">();
export type EncounterId = z.infer<typeof EncounterIdSchema>;

export const EventIdSchema = prefixedId("evt").brand<"EventId">();
export type EventId = z.infer<typeof EventIdSchema>;

export const DiscoveryIdSchema = prefixedId("disc").brand<"DiscoveryId">();
export type DiscoveryId = z.infer<typeof DiscoveryIdSchema>;

/** 内部の認証 ID。OAuth の subject を使うか独自に発行するかは未決なので、形は決めていない。 */
export const OwnerIdSchema = z.string().min(1).brand<"OwnerId">();
export type OwnerId = z.infer<typeof OwnerIdSchema>;
