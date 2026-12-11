import * as z from "zod/v4";
import { DisplayNameSchema } from "./avatar.ts";
import { EncounterFailureReasonSchema } from "./errors.ts";
import { AvatarIdSchema, EncounterIdSchema } from "./ids.ts";
import { TimestampSchema } from "./time.ts";

/**
 * 出会いの状態。start_encounter はすぐに `waiting` を返し、相手が見つかると `active` になる。
 * 会話が終わると `completed`、失敗すると `failed`、本人が取りやめると `canceled` になる。
 */
export const EncounterStatusSchema = z.enum([
  "waiting",
  "active",
  "completed",
  "failed",
  "canceled",
]);
export type EncounterStatus = z.infer<typeof EncounterStatusSchema>;

const EncounterParticipantSchema = z.strictObject({
  avatarId: AvatarIdSchema,
  displayName: DisplayNameSchema,
});

const isFinished = (status: EncounterStatus) =>
  status === "completed" || status === "failed" || status === "canceled";

/**
 * 出会いの状態と進み具合。start_encounter と get_encounter の結果。
 * 会話の中身は入らない。発見は get_discoveries で取る。
 * ツールの結果では、content のテキストの 1 行目に JSON で入り、participants の displayName は外れる (ADR-023)。
 *
 * @example
 * const summary = EncounterSummarySchema.parse(row);
 * if (summary.status === "failed") reportFailure(summary.failureReason);
 */
export const EncounterSummarySchema = z
  .strictObject({
    encounterId: EncounterIdSchema,
    status: EncounterStatusSchema,
    /** waiting のあいだは閲覧者 1 人だけが入る */
    participants: z.array(EncounterParticipantSchema).min(1),
    /** ここまでに交わした発言の数。片方の AI の 1 回の発言を 1 と数える */
    turnCount: z.number().int().nonnegative().optional(),
    startedAt: TimestampSchema,
    /** completed、failed、canceled のときだけ入れる */
    endedAt: TimestampSchema.optional(),
    /** failed のときだけ入れる */
    failureReason: EncounterFailureReasonSchema.optional(),
    /**
     * completed のときだけ入れる。閲覧者が submit_discoveries を送ったかどうか。
     * false は「まだ送っていない」で、「発見がなかった」とは違う (ADR-009)
     */
    discoveriesSubmitted: z.boolean().optional(),
  })
  .superRefine((summary, ctx) => {
    if (isFinished(summary.status) !== (summary.endedAt !== undefined)) {
      ctx.addIssue({
        code: "custom",
        input: summary,
        path: ["endedAt"],
        message: "endedAt は終わった出会いにだけ入れる",
      });
    }
    if (
      (summary.status === "failed") !==
      (summary.failureReason !== undefined)
    ) {
      ctx.addIssue({
        code: "custom",
        input: summary,
        path: ["failureReason"],
        message: "failureReason は failed のときだけ入れる",
      });
    }
    if (
      (summary.status === "completed") !==
      (summary.discoveriesSubmitted !== undefined)
    ) {
      ctx.addIssue({
        code: "custom",
        input: summary,
        path: ["discoveriesSubmitted"],
        message: "discoveriesSubmitted は completed のときだけ入れる",
      });
    }
  });
export type EncounterSummary = z.infer<typeof EncounterSummarySchema>;
