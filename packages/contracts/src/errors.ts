import * as z from "zod/v4";

/** 出会いが失敗した理由。EncounterSummary と EncounterScene の failureReason にも使う。 */
export const EncounterFailureReasonSchema = z.enum([
  /** 時間内に相手が見つからなかった */
  "no_partner",
  /** 相手は見つかったが、会話が時間内に終わらなかった */
  "timeout",
  /** 会話の途中で片方の AI が応答しなくなった、または部屋が消えた (demo-ai-to-ai#21) */
  "conversation_broken",
]);
export type EncounterFailureReason = z.infer<
  typeof EncounterFailureReasonSchema
>;

// 発見がないまま終わった出会いはエラーではない。discoveries が空の配列の、完了した出会いとして表す。
export const ContractErrorSchema = z.strictObject({
  code: z.enum([
    ...EncounterFailureReasonSchema.options,
    /** update_avatar の expectedRevision が保存されている revision と違う */
    "revision_conflict",
    /** ツールの引数がスキーマに合わない */
    "invalid_input",
    /** encounterId がない、または閲覧者がその出会いに参加していない */
    "not_found",
    /** 認証できない */
    "unauthorized",
  ]),
  message: z.string().min(1).max(500),
});
export type ContractError = z.infer<typeof ContractErrorSchema>;
