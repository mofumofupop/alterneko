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
  /** 持ち帰る本人とどう関係するか */
  whyRelevant: z.string().min(1).max(200),
  /** だれの話から得たか */
  sourceAvatarId: AvatarIdSchema,
  /** どの発言から得たか。sourceAvatarId の公開した発言のイベントを指す */
  evidenceEventIds: z.array(EventIdSchema).min(1),
  verification: VerificationSchema,
  createdAt: TimestampSchema,
});
export type Discovery = z.infer<typeof DiscoverySchema>;
