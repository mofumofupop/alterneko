import * as z from "zod/v4";
import {
  AvatarIdSchema,
  DiscoveryIdSchema,
  EncounterIdSchema,
  EventIdSchema,
} from "./ids.ts";
import { TimestampSchema } from "./time.ts";

/** 根拠を確かめたかどうか。持ち帰った本人にとって新しい情報だったかどうかは表さない。 */
export const VerificationSchema = z.enum([
  "unverified",
  "supported",
  "disputed",
]);
export type Verification = z.infer<typeof VerificationSchema>;

export const DiscoverySchema = z.strictObject({
  id: DiscoveryIdSchema,
  encounterId: EncounterIdSchema,
  /** だれに持ち帰るか */
  forAvatarId: AvatarIdSchema,
  title: z.string().min(1).max(60),
  summary: z.string().min(1).max(400),
  /** だれの話から得たか */
  sourceAvatarId: AvatarIdSchema,
  /** どの発言から得たか。sourceAvatarId の公開した発言のイベントを指す */
  evidenceEventIds: z.array(EventIdSchema).min(1),
  verification: VerificationSchema,
  createdAt: TimestampSchema,
});
export type Discovery = z.infer<typeof DiscoverySchema>;

/**
 * 発見をどこで聞いたか (ADR-033)。encounter は出会った相手の発言、board は掲示板に載った発言か貼り紙、
 * sample はサーバーが用意した見本で、実在の人の話ではない。
 */
export const DiscoveryOriginSchema = z.enum(["encounter", "board", "sample"]);
export type DiscoveryOrigin = z.infer<typeof DiscoveryOriginSchema>;

/** 掲示板から持ち帰った発見 (ADR-033)。出会ってはいないので encounterId はなく、根拠は発言、貼り紙、見本のどれか */
export const BoardDiscoverySchema = z.strictObject({
  id: DiscoveryIdSchema,
  /** だれに持ち帰るか */
  forAvatarId: AvatarIdSchema,
  title: DiscoverySchema.shape.title,
  summary: DiscoverySchema.shape.summary,
  origin: DiscoveryOriginSchema.exclude(["encounter"]),
  createdAt: TimestampSchema,
});
export type BoardDiscovery = z.infer<typeof BoardDiscoverySchema>;
