import * as z from "zod/v4";

// 発見がないまま終わった出会いはエラーではない。discoveries が空の配列の、完了した出会いとして表す。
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
