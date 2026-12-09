import * as z from "zod/v4";

/** Whether the evidence was checked. It does not say whether the finding was new to its owner. */
export const VerificationSchema = z.enum([
  "unverified",
  "supported",
  "disputed",
]);
export type Verification = z.infer<typeof VerificationSchema>;

export const DiscoverySchema = z.strictObject({
  id: z.string().min(1),
  encounterId: z.string().min(1),
  forAvatarId: z.string().min(1),
  title: z.string().min(1),
  summary: z.string().min(1),
  whyRelevant: z.string().min(1),
  sourceAvatarId: z.string().min(1),
  evidenceEventIds: z.array(z.string().min(1)).min(1),
  verification: VerificationSchema,
  createdAt: z.iso.datetime(),
});
export type Discovery = z.infer<typeof DiscoverySchema>;
