import {
  type AvatarId,
  type EncounterId,
  EncounterSummarySchema,
} from "@alterneko/contracts";

/** 相手が見つからないまま waiting でいられる秒数。過ぎたら failed (no_partner) にする (ADR-016) */
export const WAITING_TIMEOUT_SECONDS = 90;

type EncounterRow = {
  encounter_id: string;
  status: string;
  failure_reason: string | null;
  started_at: string;
  ended_at: string | null;
  turn_count: number;
};

type ParticipantRow = {
  avatar_id: string;
  display_name: string;
  discoveries_submitted_at: string | null;
};

// 閲覧者の waiting か active の出会いがあるか。start_encounter で 2 つ目を作らず、組まれもしないために使う。
const VIEWER_IS_ONGOING = `EXISTS (
  SELECT 1 FROM encounter_participants AS mine JOIN encounters AS ongoing USING (encounter_id)
  WHERE mine.avatar_id = ? AND ongoing.status IN ('waiting', 'active')
)`;

// 期限を見張るものはないので、出会いを読み書きするたびに、waiting のまま期限を過ぎた出会いを先に failed にする。
const expireWaiting = (db: D1Database, now: Date) =>
  db
    .prepare(
      "UPDATE encounters SET status = 'failed', failure_reason = 'no_partner', ended_at = ? WHERE status = 'waiting' AND started_at <= ?",
    )
    .bind(
      now.toISOString(),
      new Date(now.getTime() - WAITING_TIMEOUT_SECONDS * 1000).toISOString(),
    );

const selectEncounter = (db: D1Database, encounterId: string) =>
  db
    .prepare(
      `SELECT encounter_id, status, failure_reason, started_at, ended_at,
        (SELECT count(*) FROM events WHERE events.encounter_id = encounters.encounter_id) AS turn_count
      FROM encounters WHERE encounter_id = ?`,
    )
    .bind(encounterId);

const selectParticipants = (db: D1Database, encounterId: string) =>
  db
    .prepare(
      `SELECT p.avatar_id, a.display_name, p.discoveries_submitted_at
      FROM encounter_participants AS p JOIN avatars AS a USING (avatar_id)
      WHERE p.encounter_id = ? ORDER BY p.seat`,
    )
    .bind(encounterId);

const toSummary = (
  encounter: EncounterRow,
  participants: ParticipantRow[],
  viewer: ParticipantRow,
) =>
  EncounterSummarySchema.parse({
    encounterId: encounter.encounter_id,
    status: encounter.status,
    participants: participants.map((participant) => ({
      avatarId: participant.avatar_id,
      displayName: participant.display_name,
    })),
    turnCount: encounter.turn_count,
    startedAt: encounter.started_at,
    endedAt: encounter.ended_at ?? undefined,
    failureReason: encounter.failure_reason ?? undefined,
    discoveriesSubmitted:
      encounter.status === "completed"
        ? viewer.discoveries_submitted_at !== null
        : undefined,
  });

const readSummary = async (
  db: D1Database,
  encounterId: string,
  viewerAvatarId: AvatarId,
  now: Date,
) => {
  const [, encounterResult, participantResult] = await db.batch([
    expireWaiting(db, now),
    selectEncounter(db, encounterId),
    selectParticipants(db, encounterId),
  ]);
  const encounter = (encounterResult.results as EncounterRow[])[0];
  const participants = participantResult.results as ParticipantRow[];
  const viewer = participants.find(
    (participant) => participant.avatar_id === viewerAvatarId,
  );
  // ほかの人の出会いは、あるかどうかも見せない。
  if (encounter === undefined || viewer === undefined) {
    return null;
  }
  return toSummary(encounter, participants, viewer);
};

/**
 * 閲覧者の出会いを始める。待っている人がいれば組んで active にし、いなければ waiting で作る (ADR-009)。
 * 閲覧者に waiting か active の出会いがすでにあれば、新しく作らずにそれを返す (ADR-016)。
 * 先に待っていた側が seat 0 で、先に発言する。
 *
 * @example
 * const summary = await startEncounter(env.DB, avatar.avatarId);
 * summary.status; // => "waiting" か "active"
 */
export const startEncounter = async (db: D1Database, avatarId: AvatarId) => {
  const now = new Date();
  const nowIso = now.toISOString();
  const newEncounterId = `enc_${crypto.randomUUID()}`;
  // 1 つの batch は 1 つのトランザクションで、D1 は書き込みを 1 つずつ流す。
  // そのため、同時に呼ばれても、1 つの waiting に 2 人が入ったり、同じ人の出会いが 2 つできたりしない。
  await db.batch([
    expireWaiting(db, now),
    db
      .prepare(
        `INSERT INTO encounter_participants (encounter_id, avatar_id, seat, joined_at)
        SELECT encounter_id, ?, 1, ? FROM encounters
        WHERE status = 'waiting' AND NOT ${VIEWER_IS_ONGOING}
        ORDER BY started_at LIMIT 1`,
      )
      .bind(avatarId, nowIso, avatarId),
    db
      .prepare(
        `UPDATE encounters SET status = 'active'
        WHERE status = 'waiting' AND EXISTS (
          SELECT 1 FROM encounter_participants AS p
          WHERE p.encounter_id = encounters.encounter_id AND p.seat = 1
        )`,
      )
      .bind(),
    db
      .prepare(
        `INSERT INTO encounters (encounter_id, status, started_at)
        SELECT ?, 'waiting', ? WHERE NOT ${VIEWER_IS_ONGOING}`,
      )
      .bind(newEncounterId, nowIso, avatarId),
    db
      .prepare(
        `INSERT INTO encounter_participants (encounter_id, avatar_id, seat, joined_at)
        SELECT encounter_id, ?, 0, ? FROM encounters WHERE encounter_id = ?`,
      )
      .bind(avatarId, nowIso, newEncounterId),
  ]);
  const ongoing = await db
    .prepare(
      `SELECT p.encounter_id FROM encounter_participants AS p JOIN encounters AS e USING (encounter_id)
      WHERE p.avatar_id = ? AND e.status IN ('waiting', 'active')`,
    )
    .bind(avatarId)
    .first<{ encounter_id: string }>();
  if (ongoing === null) {
    throw new Error(
      "出会いを始めたのに、閲覧者の進んでいる出会いが見つからない",
    );
  }
  const summary = await readSummary(db, ongoing.encounter_id, avatarId, now);
  if (summary === null) {
    throw new Error(`出会い ${ongoing.encounter_id} を読めなかった`);
  }
  return summary;
};

/**
 * 閲覧者が参加している出会いの状態を返す。ない出会いや、ほかの人の出会いなら null を返す。
 *
 * @example
 * const summary = await getEncounter(env.DB, avatar.avatarId, encounterId);
 * if (summary === null) return failWith({ code: "not_found", message: "…" });
 */
export const getEncounter = (
  db: D1Database,
  avatarId: AvatarId,
  encounterId: EncounterId,
) => readSummary(db, encounterId, avatarId, new Date());
