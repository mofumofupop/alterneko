import * as z from "zod/v4";

/** 出会いが失敗した理由。EncounterSummary の failureReason にも使う。 */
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

// submit_discoveries の発見は 1 件ちょうど (ADR-014)。件数や根拠が合わないときは invalid_input を返す。
export const ContractErrorSchema = z.strictObject({
  code: z.enum([
    ...EncounterFailureReasonSchema.options,
    /** update_avatar の expectedRevision が保存されている revision と違う */
    "revision_conflict",
    /** ツールの引数がスキーマに合わない */
    "invalid_input",
    /** encounterId や discoveryId がない、または閲覧者のものではない */
    "not_found",
    /** 認証できない */
    "unauthorized",
    /** send_encounter_message を、active でない出会いに送った */
    "encounter_not_active",
    /** send_encounter_message を、相手の番に送った */
    "not_your_turn",
    /** submit_discoveries を、completed でない出会いに送った (会話の途中、failed、canceled) */
    "encounter_not_completed",
    /** submit_discoveries を、受け付け済みの出会いにもう一度送った */
    "already_submitted",
    /** サーバーで想定していない失敗が起きた。原因はサーバーのログに残し、message には書かない */
    "internal_error",
  ]),
  message: z.string().min(1).max(500),
});
export type ContractError = z.infer<typeof ContractErrorSchema>;
