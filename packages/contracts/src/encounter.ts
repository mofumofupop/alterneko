import * as z from "zod/v4";

export const EncounterStatusSchema = z.enum([
  "waiting",
  "active",
  "completed",
  "failed",
  "canceled",
]);
export type EncounterStatus = z.infer<typeof EncounterStatusSchema>;
