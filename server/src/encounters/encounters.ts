import {
  type AvatarId,
  type EncounterId,
  EncounterIdSchema,
  EncounterSummarySchema,
  EventIdSchema,
} from "@alterneko/contracts";
import { LONG_POLL_SECONDS, MESSAGE_LIMIT } from "../conversation/limits.ts";
import { IS_SETTLED_DISCOVERY, outingCutoff } from "../discoveries/pending.ts";
import {
  type ConversationEvent,
  moveForSequence,
  FIRST_SPEAKER_SEAT,
  speakerSeat,
} from "./turns.ts";
import { type EndReason, findMessageViolation } from "./message-rules.ts";

/** 相手が見つからないまま waiting でいられる秒数。過ぎたら failed (no_partner) にする (ADR-016) */
export const WAITING_TIMEOUT_SECONDS = 90;

/** active のあいだ、番の人が発言しないでいられる秒数。過ぎたら failed (conversation_broken) にする (ADR-017) */
export const CONVERSATION_IDLE_SECONDS = 120;

/** 組んでから会話を終えるまでの秒数の上限。過ぎたら failed (timeout) にする (ADR-017) */
export const CONVERSATION_TIMEOUT_SECONDS = 15 * 60;

type EncounterRow = {
  encounter_id: string;
  status: string;
  failure_reason: string | null;
  started_at: string;
  ended_at: string | null;
  first_speaker_seat: number;
};

type ParticipantRow = {
  avatar_id: string;
  display_name: string;
  seat: number;
  discoveries_submitted_at: string | null;
};

type EventRow = {
  event_id: string;
  sequence: number;
  seat: number;
  text: string;
  end_reason: string | null;
};

// 閲覧者の waiting か active の出会いがあるか。start_encounter で 2 つ目を作らず、組まれもしないために使う。
const VIEWER_IS_ONGOING = `EXISTS (
  SELECT 1 FROM encounter_participants AS mine JOIN encounters AS ongoing USING (encounter_id)
  WHERE mine.avatar_id = ? AND ongoing.status IN ('waiting', 'active')
)`;

// 待っている猫と閲覧者が OUTING_WINDOW_HOURS 時間以内に会話を終えていて、その出会いの発見を両方が見せ終えてはいないか (ADR-034)。
// 発見ではなく出会いを見るのは、発見を送っていない相手や、unsafe で終えて発見を送らない相手とも、すぐには組まないため。
const MET_RECENTLY = `EXISTS (
  SELECT 1 FROM encounter_participants AS host
    JOIN encounter_participants AS theirs ON theirs.avatar_id = host.avatar_id
    JOIN encounter_participants AS mine ON mine.encounter_id = theirs.encounter_id AND mine.avatar_id = ?
    JOIN encounters AS met ON met.encounter_id = theirs.encounter_id
  WHERE host.encounter_id = encounters.encounter_id
    AND met.status = 'completed' AND met.ended_at > ?
    AND (
      SELECT count(DISTINCT d.for_avatar_id) FROM discoveries AS d
      WHERE d.encounter_id = met.encounter_id AND ${IS_SETTLED_DISCOVERY}
    ) < 2
)`;

// 組んだ時刻は、あとから入った seat 1 の joined_at。
const PAIRED_AT = `(SELECT p.joined_at FROM encounter_participants AS p
  WHERE p.encounter_id = encounters.encounter_id AND p.seat = 1)`;

const secondsBefore = (now: Date, seconds: number) =>
  new Date(now.getTime() - seconds * 1000).toISOString();

// 最後の発言の時刻。まだ発言がなければ組んだ時刻。
const LAST_ACTIVITY_AT = `coalesce(
  (SELECT max(e.created_at) FROM events AS e WHERE e.encounter_id = encounters.encounter_id),
  ${PAIRED_AT}
)`;

// 組み合わせを探すときは候補全体、出会いを読むときはその 1 件の期限を確かめる。
// active の失敗の理由は、呼ばれた時刻ではなく、2 つの期限 (最後の発言 + IDLE、組んだ時刻 + TIMEOUT) のどちらが先に来たかで決める。
// 最後の発言 + IDLE <= 組んだ時刻 + TIMEOUT を、最後の発言 <= 組んだ時刻 + (TIMEOUT - IDLE) として比べる。
const expireStale = (db: D1Database, now: Date, encounterId?: string) => {
  const nowIso = now.toISOString();
  const scope = encounterId === undefined ? "" : " AND encounter_id = ?";
  const scopeArgs = encounterId === undefined ? [] : [encounterId];
  return [
    db
      .prepare(
        `UPDATE encounters SET status = 'failed', failure_reason = 'no_partner', ended_at = ?
        WHERE status = 'waiting' AND started_at <= ?${scope}`,
      )
      .bind(nowIso, secondsBefore(now, WAITING_TIMEOUT_SECONDS), ...scopeArgs),
    db
      .prepare(
        `UPDATE encounters SET status = 'failed', ended_at = ?,
          failure_reason = CASE
            WHEN ${LAST_ACTIVITY_AT} <= strftime('%Y-%m-%dT%H:%M:%fZ', ${PAIRED_AT}, ?)
            THEN 'conversation_broken' ELSE 'timeout' END
        WHERE status = 'active' AND (${LAST_ACTIVITY_AT} <= ? OR ${PAIRED_AT} <= ?)${scope}`,
      )
      .bind(
        nowIso,
        `+${CONVERSATION_TIMEOUT_SECONDS - CONVERSATION_IDLE_SECONDS} seconds`,
        secondsBefore(now, CONVERSATION_IDLE_SECONDS),
        secondsBefore(now, CONVERSATION_TIMEOUT_SECONDS),
        ...scopeArgs,
      ),
  ];
};

const readConversation = async (
  db: D1Database,
  encounterId: string,
  viewerAvatarId: AvatarId,
  now: Date,
) => {
  const results = await db.batch([
    ...expireStale(db, now, encounterId),
    db
      .prepare(
        "SELECT encounter_id, status, failure_reason, started_at, ended_at, first_speaker_seat FROM encounters WHERE encounter_id = ?",
      )
      .bind(encounterId),
    db
      .prepare(
        `SELECT p.avatar_id, a.display_name, p.seat, p.discoveries_submitted_at
        FROM encounter_participants AS p JOIN avatars AS a USING (avatar_id)
        WHERE p.encounter_id = ? ORDER BY p.seat`,
      )
      .bind(encounterId),
    db
      .prepare(
        `SELECT e.event_id, e.sequence, p.seat, e.text, e.end_reason
        FROM events AS e JOIN encounter_participants AS p
          ON p.encounter_id = e.encounter_id AND p.avatar_id = e.author_avatar_id
        WHERE e.encounter_id = ? ORDER BY e.sequence`,
      )
      .bind(encounterId),
  ]);
  const [encounterResult, participantResult, eventResult] = results.slice(-3);
  const encounter = (encounterResult.results as EncounterRow[])[0];
  const participants = participantResult.results as ParticipantRow[];
  const viewer = participants.find(
    (participant) => participant.avatar_id === viewerAvatarId,
  );
  // ほかの人の出会いは、あるかどうかも見せない。
  if (encounter === undefined || viewer === undefined) {
    return null;
  }
  const eventRows = eventResult.results as EventRow[];
  const events: ConversationEvent[] = eventRows.map((row) => ({
    eventId: EventIdSchema.parse(row.event_id),
    sequence: row.sequence,
    seat: row.seat,
    text: row.text,
  }));
  const summary = EncounterSummarySchema.parse({
    encounterId: encounter.encounter_id,
    status: encounter.status,
    participants: participants.map((participant) => ({
      avatarId: participant.avatar_id,
      displayName: participant.display_name,
    })),
    turnCount: events.length,
    startedAt: encounter.started_at,
    endedAt: encounter.ended_at ?? undefined,
    failureReason: encounter.failure_reason ?? undefined,
    discoveriesSubmitted:
      encounter.status === "completed"
        ? viewer.discoveries_submitted_at !== null
        : undefined,
  });
  // conversation_broken は、番の人が送らないまま期限を過ぎたときにだけ起きるので、次の番の人が黙った側になる。
  const silent =
    summary.failureReason === "conversation_broken"
      ? speakerSeat(events.length + 1, encounter.first_speaker_seat) ===
        viewer.seat
        ? ("self" as const)
        : ("partner" as const)
      : undefined;
  // unsafe で会話を終えた人には発見を求めない (ADR-032)。
  const unsafeEnder = eventRows.find((row) => row.end_reason === "unsafe");
  const endedUnsafeBy =
    unsafeEnder === undefined
      ? undefined
      : unsafeEnder.seat === viewer.seat
        ? ("self" as const)
        : ("partner" as const);
  return {
    summary,
    viewerSeat: viewer.seat,
    firstSpeakerSeat: encounter.first_speaker_seat,
    events,
    silent,
    endedUnsafeBy,
  };
};

/** 出会いの状態と、閲覧者の席、保存した発言、会話が切れたときに黙った側。案内を作るのに使う */
export type Conversation = NonNullable<
  Awaited<ReturnType<typeof readConversation>>
>;

const readExisting = async (
  db: D1Database,
  encounterId: string,
  viewerAvatarId: AvatarId,
  now: Date,
) => {
  const conversation = await readConversation(
    db,
    encounterId,
    viewerAvatarId,
    now,
  );
  if (conversation === null) {
    throw new Error(`出会い ${encounterId} を読めなかった`);
  }
  return conversation;
};

/**
 * 閲覧者の出会いを始める。待っている人がいれば組んで active にし、いなければ waiting で作る (ADR-009)。
 * 閲覧者に waiting か active の出会いがすでにあれば、新しく作らずにそれを返す (ADR-016)。
 * 最近会話を終えた相手とは、両方がその発見をご主人に見せ終えるまで組まない (ADR-034)。
 * 先に待っていた側が seat 0、あとから入った側が seat 1 で、新しい出会いでは seat 1 が先に発言する (ADR-027)。
 *
 * @example
 * const { summary } = await startEncounter(env.DB, avatar.avatarId);
 * summary.status; // => "waiting" か "active"
 */
export const startEncounter = async (db: D1Database, avatarId: AvatarId) => {
  const now = new Date();
  const nowIso = now.toISOString();
  const newEncounterId = `enc_${crypto.randomUUID()}`;
  // 1 つの batch は 1 つのトランザクションで、D1 は書き込みを 1 つずつ流す。
  // そのため、同時に呼ばれても、1 つの waiting に 2 人が入ったり、同じ人の出会いが 2 つできたりしない。
  const results = await db.batch<{ encounter_id: string }>([
    ...expireStale(db, now),
    db
      .prepare(
        `INSERT INTO encounter_participants (encounter_id, avatar_id, seat, joined_at, appearance_preset_id, display_name)
        SELECT encounter_id, viewer.avatar_id, 1, ?, viewer.preset_id, viewer.display_name
        FROM encounters, avatars AS viewer
        WHERE viewer.avatar_id = ? AND status = 'waiting' AND NOT ${VIEWER_IS_ONGOING} AND NOT ${MET_RECENTLY}
        ORDER BY started_at LIMIT 1`,
      )
      .bind(nowIso, avatarId, avatarId, avatarId, outingCutoff(now)),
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
        // これから作る出会いは、出かける前にご主人へ伝えてあるので、掲示板に載せる (ADR-033)。
        `INSERT INTO encounters (encounter_id, status, started_at, first_speaker_seat, on_board)
        SELECT ?, 'waiting', ?, ?, 1 WHERE NOT ${VIEWER_IS_ONGOING}`,
      )
      .bind(newEncounterId, nowIso, FIRST_SPEAKER_SEAT, avatarId),
    db
      .prepare(
        `INSERT INTO encounter_participants (encounter_id, avatar_id, seat, joined_at, appearance_preset_id, display_name)
        SELECT encounter_id, viewer.avatar_id, 0, ?, viewer.preset_id, viewer.display_name
        FROM encounters, avatars AS viewer
        WHERE encounter_id = ? AND viewer.avatar_id = ?`,
      )
      .bind(nowIso, newEncounterId, avatarId),
    db
      .prepare(
        `SELECT p.encounter_id FROM encounter_participants AS p JOIN encounters AS e USING (encounter_id)
        WHERE p.avatar_id = ? AND e.status IN ('waiting', 'active')`,
      )
      .bind(avatarId),
  ]);
  const ongoing = results.at(-1)?.results[0];
  if (ongoing === undefined) {
    throw new Error(
      "出会いを始めたのに、閲覧者の進んでいる出会いが見つからない",
    );
  }
  return readExisting(db, ongoing.encounter_id, avatarId, now);
};

/**
 * 閲覧者が参加している出会いを返す。ない出会いや、ほかの人の出会いなら null を返す。
 *
 * @example
 * const conversation = await getEncounter(env.DB, avatar.avatarId, encounterId);
 * if (conversation === null) return failWith({ code: "not_found", message: "…" });
 */
export const getEncounter = (
  db: D1Database,
  avatarId: AvatarId,
  encounterId: EncounterId,
) => readConversation(db, encounterId, avatarId, new Date());

/**
 * 閲覧者の進んでいる出会い (waiting か active) を返す。なければ null を返す。期限を過ぎていた出会いは failed にして、ないものとして扱う。
 *
 * @example
 * const ongoing = await findOngoingEncounter(env.DB, avatar.avatarId);
 */
export const findOngoingEncounter = async (
  db: D1Database,
  avatarId: AvatarId,
) => {
  const row = await db
    .prepare(
      `SELECT p.encounter_id FROM encounter_participants AS p JOIN encounters AS e USING (encounter_id)
      WHERE p.avatar_id = ? AND e.status IN ('waiting', 'active') LIMIT 1`,
    )
    .bind(avatarId)
    .first<{ encounter_id: string }>();
  if (row === null) {
    return null;
  }
  const conversation = await getEncounter(
    db,
    avatarId,
    EncounterIdSchema.parse(row.encounter_id),
  );
  const status = conversation?.summary.status;
  return status === "waiting" || status === "active" ? conversation : null;
};

const FIRST_PROGRESS_CHECK_MILLISECONDS = 2000;
const PROGRESS_CHECK_INTERVAL_MILLISECONDS = 4000;

const realSleep = (milliseconds: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, milliseconds));

const isWaitingForOthers = ({
  summary,
  viewerSeat,
  firstSpeakerSeat,
  events,
}: Conversation) =>
  summary.status === "waiting" ||
  (summary.status === "active" &&
    speakerSeat(events.length + 1, firstSpeakerSeat) !== viewerSeat);

// 状態と発言の数だけを読む。期限切れの判定 (expireStale) はしないので、最後に readConversation で読み直す。
const readProgress = (db: D1Database, encounterId: EncounterId) =>
  db
    .prepare(
      `SELECT status, (SELECT count(*) FROM events WHERE encounter_id = ?) AS event_count
      FROM encounters WHERE encounter_id = ?`,
    )
    .bind(encounterId, encounterId)
    .first<{ status: string; event_count: number }>();

/**
 * 読んだ会話が、相手を探しているところか相手の番なら、自分の番になるか会話が終わるまで最長 LONG_POLL_SECONDS 秒待って返す (ADR-027)。
 * 相手と組めてもまだ相手の番なら、待ち続ける。自分の番や終わった会話は、待たずにそのまま返す。
 * sleep はテストで時間を進めるために差し替える。
 * Workers の無料プランの CPU の上限は呼び出し 1 回ごとにかかるので、待つあいだは状態と発言の数だけを確かめ、
 * 会話全体を読み直すのは、それが変わったときと待ち終えたときだけにする。
 *
 * @example
 * const conversation = await waitForProgress(env.DB, avatar.avatarId, await startEncounter(env.DB, avatar.avatarId));
 */
export const waitForProgress = async (
  db: D1Database,
  avatarId: AvatarId,
  conversation: Conversation,
  {
    sleep = realSleep,
  }: { sleep?: (milliseconds: number) => Promise<void> } = {},
) => {
  const { encounterId } = conversation.summary;
  // 期限切れの判定 (expireStale) は会話全体を読むときにだけするので、待ち終えたら必ず読み直す。
  const readAgain = async () => {
    const latest = await getEncounter(db, avatarId, encounterId);
    // 参加している出会いの行は消さないので、読んだ会話が読み直せないなら DB が壊れている。
    if (latest === null) {
      throw new Error(`出会い ${encounterId} を読み直せない`);
    }
    return latest;
  };
  const deadline = Date.now() + LONG_POLL_SECONDS * 1000;
  let current = conversation;
  let interval = FIRST_PROGRESS_CHECK_MILLISECONDS;
  while (isWaitingForOthers(current)) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      return readAgain();
    }
    await sleep(Math.min(interval, remaining));
    if (Date.now() >= deadline) {
      return readAgain();
    }
    const progress = await readProgress(db, encounterId);
    interval = PROGRESS_CHECK_INTERVAL_MILLISECONDS;
    if (
      progress === null ||
      progress.status !== current.summary.status ||
      progress.event_count !== current.events.length
    ) {
      current = await readAgain();
    }
  }
  return current;
};

/**
 * 相手を探すのを、WAITING_TIMEOUT_SECONDS を待たずに切り上げ、failed (no_partner) にする (ADR-034)。
 * 切り上げる直前に相手と組めていたら何も変えず、その会話を返す。
 *
 * @example
 * const conversation = await stopWaiting(env.DB, avatar.avatarId, encounterId);
 */
export const stopWaiting = async (
  db: D1Database,
  avatarId: AvatarId,
  encounterId: EncounterId,
) => {
  const now = new Date();
  await db
    .prepare(
      `UPDATE encounters SET status = 'failed', failure_reason = 'no_partner', ended_at = ?
      WHERE encounter_id = ? AND status = 'waiting' AND EXISTS (
        SELECT 1 FROM encounter_participants AS p
        WHERE p.encounter_id = encounters.encounter_id AND p.avatar_id = ?
      )`,
    )
    .bind(now.toISOString(), encounterId, avatarId)
    .run();
  return readExisting(db, encounterId, avatarId, now);
};

/**
 * 閲覧者の番の発言を 1 通保存する。sequence と createdAt はサーバーが付け、操作は sequence から決める (ADR-009)。
 * 最後の 1 通 (MESSAGE_LIMIT 通目) か、end が true の発言で出会いを completed にする。1 通目の end は無視する。
 * EARLY_END_FROM_SEQUENCE 通目より前の end は、endReason が unsafe でなければ invalid_input にする (ADR-027)。
 *
 * @example
 * const result = await sendEncounterMessage(env.DB, avatarId, encounterId, { text: "…", end: false, endReason: "exhausted" });
 * if (!result.ok) return failWith({ code: result.reason, message: "…" });
 */
export const sendEncounterMessage = async (
  db: D1Database,
  avatarId: AvatarId,
  encounterId: EncounterId,
  {
    text,
    end,
    endReason = "exhausted",
  }: { text: string; end: boolean; endReason?: EndReason },
) => {
  const now = new Date();
  const before = await readConversation(db, encounterId, avatarId, now);
  if (before === null) {
    return { ok: false, reason: "not_found" } as const;
  }
  if (before.summary.status !== "active") {
    return { ok: false, reason: "encounter_not_active" } as const;
  }
  const sequence = before.events.length + 1;
  if (speakerSeat(sequence, before.firstSpeakerSeat) !== before.viewerSeat) {
    return { ok: false, reason: "not_your_turn" } as const;
  }
  const violation = findMessageViolation({
    text,
    sequence,
    end,
    endReason,
    previousTexts: before.events.map((event) => event.text),
  });
  if (violation !== undefined) {
    return { ok: false, reason: "invalid_input", message: violation } as const;
  }
  const eventId = `evt_${crypto.randomUUID()}`;
  // 1 通目で終えると、送った側には根拠にできる相手の発言が 1 つもなく、発見を送れない (ADR-014)。そのため 1 通目の end は無視する。
  const endsByEnd = end && sequence > 1;
  const ends = endsByEnd || sequence >= MESSAGE_LIMIT;
  const move = (() => {
    if (sequence === 1) {
      return "first";
    }
    // end で早く終える発言は操作を行わない (END_EARLY) ので、最後の 1 通として記録する。
    return ends ? "last" : (moveForSequence(encounterId, sequence) ?? "last");
  })();
  const nowIso = now.toISOString();
  // 読んでから書くまでに、同じ人の別の呼び出しが同じ番を送っていたり、期限で failed になっていたりすることがある。
  // そのときは何も書かず、読み直して送れなかった理由を返す。
  const [inserted] = await db.batch([
    db
      .prepare(
        `INSERT INTO events (event_id, encounter_id, sequence, author_avatar_id, text, move, ends_conversation, end_reason, created_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? FROM encounters WHERE encounter_id = ? AND status = 'active'
        ON CONFLICT (encounter_id, sequence) DO NOTHING
        RETURNING event_id`,
      )
      .bind(
        eventId,
        encounterId,
        sequence,
        avatarId,
        text,
        move,
        ends ? 1 : 0,
        endsByEnd ? endReason : null,
        nowIso,
        encounterId,
      ),
    db
      .prepare(
        `UPDATE encounters SET status = 'completed', ended_at = ?
        WHERE encounter_id = ? AND status = 'active' AND ? = 1
          AND EXISTS (SELECT 1 FROM events WHERE event_id = ?)`,
      )
      .bind(nowIso, encounterId, ends ? 1 : 0, eventId),
  ]);
  const after = await readExisting(db, encounterId, avatarId, now);
  if (inserted.results.length === 0) {
    return {
      ok: false,
      reason:
        after.summary.status === "active"
          ? "not_your_turn"
          : "encounter_not_active",
    } as const;
  }
  return { ok: true, conversation: after, ended: ends } as const;
};
