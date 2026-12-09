import * as z from "zod/v4";

// An encounter that ends with no discovery is not an error: it is a completed
// encounter whose discoveries array is empty.
export const ContractErrorSchema = z.strictObject({
  code: z.enum([
    "no_encounter",
    "connection_failed",
    "deleted",
    "invalid_preset",
    "unauthorized",
  ]),
  message: z.string().min(1),
});
export type ContractError = z.infer<typeof ContractErrorSchema>;
