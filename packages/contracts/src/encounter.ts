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

type Lifecycle = {
  status: EncounterStatus;
  failureReason?: z.infer<typeof EncounterFailureReasonSchema>;
};
type LifecycleIssue = { path: PropertyKey[]; message: string };

/** failureReason は failed のときだけ必須で、それ以外では入れない。EncounterScene でも使う。 */
export const findFailureReasonIssues = ({
  status,
  failureReason,
}: Lifecycle): LifecycleIssue[] => {
  if (status === "failed" && failureReason === undefined) {
    return [
      { path: ["failureReason"], message: "failed には failureReason が要る" },
    ];
  }
  if (status !== "failed" && failureReason !== undefined) {
    return [
      {
        path: ["failureReason"],
        message: "failureReason は failed のときだけ入れる",
      },
    ];
  }
  return [];
};

const EncounterParticipantSchema = z.strictObject({
  avatarId: AvatarIdSchema,
  displayName: DisplayNameSchema,
});

const isFinished = (status: EncounterStatus) =>
  status === "completed" || status === "failed" || status === "canceled";

/**
 * 出会いの状態だけをまとめたもの。start_encounter の結果。
 * 会話の中身は入らないので、再生するときは get_encounter_scene で EncounterScene を取る。
 *
 * @example
 * const summary = EncounterSummarySchema.parse(result.structuredContent);
 * if (summary.status === "failed") showFailure(summary.failureReason);
 */
export const EncounterSummarySchema = z
  .strictObject({
    encounterId: EncounterIdSchema,
    status: EncounterStatusSchema,
    /** waiting のあいだは閲覧者 1 人だけが入る */
    participants: z.array(EncounterParticipantSchema).min(1),
    startedAt: TimestampSchema,
    /** completed、failed、canceled のときだけ入れる */
    endedAt: TimestampSchema.optional(),
    failureReason: EncounterFailureReasonSchema.optional(),
  })
  .superRefine((summary, ctx) => {
    const endedAtIssues =
      isFinished(summary.status) === (summary.endedAt !== undefined)
        ? []
        : [
            {
              path: ["endedAt"],
              message: "endedAt は終わった出会いにだけ入れる",
            },
          ];
    for (const issue of [
      ...findFailureReasonIssues(summary),
      ...endedAtIssues,
    ]) {
      ctx.addIssue({ code: "custom", input: summary, ...issue });
    }
  });
export type EncounterSummary = z.infer<typeof EncounterSummarySchema>;
