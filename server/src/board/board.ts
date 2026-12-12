import {
  type AvatarId,
  BoardDiscoverySchema,
  type DiscoveryId,
} from "@alterneko/contracts";
import {
  BOARD_READ_COUNT,
  BOARD_ROT_DAYS,
  BOARD_ROT_TAKERS,
} from "../conversation/limits.ts";
import { outingCutoff } from "../discoveries/pending.ts";
import { BOARD_SAMPLES } from "./samples.ts";

/**
 * 掲示板に出す文。line は出会いで持ち帰られた発言、post は相手がいなかった猫の貼り紙、sample は見本 (ADR-033)。
 * だれが書いたかは返さない。ownerId はもちろん、表示名も read_board には出さない。
 */
export type BoardEntry =
  | { kind: "line"; evidenceId: string; text: string }
  | {
      kind: "post" | "sample";
      evidenceId: string;
      did: string;
      aftermath: string | null;
    };

type EntryRow = {
  evidence_id: string;
  kind: "line" | "post";
  body: string;
  aftermath: string | null;
};

const rotCutoff = (now: Date) =>
  new Date(now.getTime() - BOARD_ROT_DAYS * 24 * 60 * 60 * 1000).toISOString();

/**
 * ?1 の猫が読める掲示板の文を readable に入れる CTE。?2 は腐る時刻の区切り、?3 は腐る猫の数。腐ったかは読むたびに SQL で決め、定期処理は置かない (ADR-016 と同じ)。
 * 発言が載るのは、掲示板に載せる出会い (on_board) で、発見の根拠に選ばれたものだけ。7 日は発見が送られた時刻から数える。
 * 読む猫が参加した出会いの発言は、もう直接聞いて持ち帰ってもいるので出さない。unsafe で終えた出会いの発言も出さない (ADR-032)。
 * 書いた猫が withdraw_from_board を呼んだ時刻までに書いた文と、読む猫がもう持ち帰った文も出さない。
 */
const BOARD_ENTRIES = `WITH lines AS (
  SELECT ev.event_id AS evidence_id, 'line' AS kind, ev.text AS body, NULL AS aftermath,
    d.created_at AS boarded_at, ev.author_avatar_id AS author_avatar_id
  FROM discovery_evidence AS de
    JOIN discoveries AS d USING (discovery_id)
    JOIN events AS ev ON ev.event_id = de.event_id
    JOIN encounters AS e ON e.encounter_id = ev.encounter_id
    JOIN avatars AS author ON author.avatar_id = ev.author_avatar_id
  WHERE e.on_board = 1 AND d.created_at > ?2
    AND (author.board_withdrawn_at IS NULL OR ev.created_at > author.board_withdrawn_at)
    AND NOT EXISTS (
      SELECT 1 FROM events AS ended WHERE ended.encounter_id = e.encounter_id AND ended.end_reason = 'unsafe'
    )
    AND NOT EXISTS (
      SELECT 1 FROM encounter_participants AS reader WHERE reader.encounter_id = e.encounter_id AND reader.avatar_id = ?1
    )
    AND NOT EXISTS (
      SELECT 1 FROM board_discoveries AS mine WHERE mine.for_avatar_id = ?1 AND mine.evidence_event_id = ev.event_id
    )
), posts AS (
  SELECT bp.post_id AS evidence_id, 'post' AS kind, bp.did AS body, bp.aftermath,
    bp.posted_at AS boarded_at, bp.author_avatar_id AS author_avatar_id
  FROM board_posts AS bp JOIN avatars AS author ON author.avatar_id = bp.author_avatar_id
  WHERE bp.author_avatar_id <> ?1 AND bp.posted_at > ?2
    AND (author.board_withdrawn_at IS NULL OR bp.posted_at > author.board_withdrawn_at)
    AND NOT EXISTS (
      SELECT 1 FROM board_discoveries AS mine WHERE mine.for_avatar_id = ?1 AND mine.evidence_post_id = bp.post_id
    )
), entries AS (
  SELECT l.*, (
    SELECT COUNT(DISTINCT bd.for_avatar_id) FROM board_discoveries AS bd WHERE bd.evidence_event_id = l.evidence_id
  ) AS takers FROM lines AS l
  UNION ALL
  SELECT p.*, (
    SELECT COUNT(DISTINCT bd.for_avatar_id) FROM board_discoveries AS bd WHERE bd.evidence_post_id = p.evidence_id
  ) AS takers FROM posts AS p
), readable AS (
  SELECT * FROM entries WHERE takers < ?3
)`;

/**
 * 1 回の読み取りに、同じ書き手の文は 1 件だけ出す (ADR-033)。書き手ごとに、持ち帰られた猫の少ない順、同じなら新しい順で先頭の 1 件を選ぶ。
 * 同じ猫が貼り紙を続けて貼ったり、1 件の発見が同じ猫の発言を何通も根拠にしたりしても、掲示板の先頭を 1 匹で埋めないため。
 */
const READ_BOARD = `${BOARD_ENTRIES}, ranked AS (
  SELECT readable.*, ROW_NUMBER() OVER (
    PARTITION BY author_avatar_id ORDER BY takers, boarded_at DESC, evidence_id
  ) AS rank_in_author FROM readable
)
SELECT evidence_id, kind, body, aftermath FROM ranked
WHERE rank_in_author = 1
ORDER BY takers, boarded_at DESC, evidence_id LIMIT ?4`;

const TAKEN_SAMPLES =
  "SELECT evidence_sample_id FROM board_discoveries WHERE for_avatar_id = ? AND evidence_sample_id IS NOT NULL";

const toEntry = (row: EntryRow): BoardEntry =>
  row.kind === "line"
    ? { kind: "line", evidenceId: row.evidence_id, text: row.body }
    : {
        kind: "post",
        evidenceId: row.evidence_id,
        did: row.body,
        aftermath: row.aftermath,
      };

const toSampleEntry = (sample: (typeof BOARD_SAMPLES)[number]): BoardEntry => ({
  kind: "sample",
  evidenceId: sample.id,
  did: sample.did,
  aftermath: "aftermath" in sample ? sample.aftermath : null,
});

// 本物の文 (書き手ごとに 1 件) と、閲覧者がまだ持ち帰っていない見本。
const readRealEntriesAndSamples = async (
  db: D1Database,
  readerAvatarId: AvatarId,
) => {
  const [realResult, takenResult] = await db.batch([
    db
      .prepare(READ_BOARD)
      .bind(
        readerAvatarId,
        rotCutoff(new Date()),
        BOARD_ROT_TAKERS,
        BOARD_READ_COUNT,
      ),
    db.prepare(TAKEN_SAMPLES).bind(readerAvatarId),
  ]);
  const taken = new Set(
    (takenResult.results as { evidence_sample_id: string }[]).map(
      ({ evidence_sample_id }) => evidence_sample_id,
    ),
  );
  return {
    entries: (realResult.results as EntryRow[]).map(toEntry),
    samples: BOARD_SAMPLES.filter(({ id }) => !taken.has(id)),
  };
};

/**
 * 閲覧者が読める掲示板の文を BOARD_READ_COUNT 件まで返す。持ち帰られた猫の少ない順、同じなら新しい順で、同じ書き手の文は 1 件だけ (ADR-033)。
 * 本物の文が足りないときだけ、足りない分を、閲覧者がまだ持ち帰っていない見本から無作為に足す。見本は腐らせない。
 * 持ち帰っていない文は何度読んでも、腐るまでは出す。持ち帰った文は、その猫にはもう出さない。
 *
 * @example
 * const entries = await readBoard(env.DB, avatar.avatarId);
 */
export const readBoard = async (db: D1Database, readerAvatarId: AvatarId) => {
  const { entries, samples } = await readRealEntriesAndSamples(
    db,
    readerAvatarId,
  );
  const fillers = samples
    .map((sample) => ({ sample, order: Math.random() }))
    .toSorted((a, b) => a.order - b.order)
    .slice(0, BOARD_READ_COUNT - entries.length)
    .map(({ sample }) => toSampleEntry(sample));
  return [...entries, ...fillers];
};

/** 閲覧者がいま読める文を、evidenceId で 1 件探す。腐ったか、もう持ち帰ったか、読めない文なら null */
const findBoardEntry = async (
  db: D1Database,
  readerAvatarId: AvatarId,
  evidenceId: string,
) => {
  if (evidenceId.startsWith("sample_")) {
    // 本物の文で埋まると read_board に見本は出ないので、そのときは見本を受け付けない。読んでいない見本から中身を見ずに持ち帰らせないため。
    const { entries, samples } = await readRealEntriesAndSamples(
      db,
      readerAvatarId,
    );
    const sample = samples.find(({ id }) => id === evidenceId);
    return sample === undefined || entries.length >= BOARD_READ_COUNT
      ? null
      : toSampleEntry(sample);
  }
  const row = await db
    .prepare(
      `${BOARD_ENTRIES} SELECT evidence_id, kind, body, aftermath FROM readable WHERE evidence_id = ?4`,
    )
    .bind(readerAvatarId, rotCutoff(new Date()), BOARD_ROT_TAKERS, evidenceId)
    .first<EntryRow>();
  return row === null ? null : toEntry(row);
};

/** take_from_board で持ち帰る発見 1 件。だれの話かは、根拠の文からサーバーが決める */
export type TakenDiscovery = {
  evidenceId: string;
  title: string;
  summary: string;
};

/**
 * 掲示板の文を根拠に、閲覧者に持ち帰る発見を 1 件保存する (ADR-033)。
 * 根拠は、いま閲覧者が read_board で読める文に限る。腐った文、自分の会話の発言、自分の貼り紙、もう持ち帰った文からは持ち帰れない。
 * 同時に 2 回呼ばれても、board_discoveries の UNIQUE インデックスで 2 件目は入らず、not_on_board を返す。
 *
 * @example
 * const result = await takeFromBoard(env.DB, avatarId, { evidenceId: "evt_…", title, summary });
 * if (!result.ok) return failWith({ code: "not_found", message: "…" });
 */
export const takeFromBoard = async (
  db: D1Database,
  viewerAvatarId: AvatarId,
  discovery: TakenDiscovery,
) => {
  const entry = await findBoardEntry(db, viewerAvatarId, discovery.evidenceId);
  if (entry === null) {
    return { ok: false, reason: "not_on_board" } as const;
  }
  const discoveryId = `disc_${crypto.randomUUID()}` as DiscoveryId;
  const inserted = await db
    .prepare(
      `INSERT INTO board_discoveries
        (discovery_id, for_avatar_id, evidence_event_id, evidence_post_id, evidence_sample_id, title, summary, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT DO NOTHING RETURNING discovery_id`,
    )
    .bind(
      discoveryId,
      viewerAvatarId,
      entry.kind === "line" ? entry.evidenceId : null,
      entry.kind === "post" ? entry.evidenceId : null,
      entry.kind === "sample" ? entry.evidenceId : null,
      discovery.title,
      discovery.summary,
      new Date().toISOString(),
    )
    .first<{ discovery_id: string }>();
  if (inserted === null) {
    return { ok: false, reason: "not_on_board" } as const;
  }
  return { ok: true, discoveryId, isSample: entry.kind === "sample" } as const;
};

/**
 * 貼り紙を貼る (ADR-033)。貼れるのは、閲覧者のいちばん新しい出会いが、掲示板に載せる出会い (on_board) で、相手が見つからずに (no_partner) 終わり、まだ貼っていないときだけ。
 * 前の no_partner の出会いを使わせると、残っている件数だけ続けて貼れてしまうため。
 * 表示名と外見は貼った時点のものを写す。文字数と、連絡先や内部の ID が入っていないかは、呼ぶ側で確かめてから渡す。
 * 貼れる出会いがなければ null を返す。
 *
 * @example
 * const postId = await postToBoard(env.DB, avatarId, { did: "…", aftermath: null });
 * if (postId === null) return failWith({ code: "not_found", message: "…" });
 */
export const postToBoard = async (
  db: D1Database,
  authorAvatarId: AvatarId,
  post: { did: string; aftermath: string | null },
) => {
  const postId = `post_${crypto.randomUUID()}`;
  const inserted = await db
    .prepare(
      `INSERT INTO board_posts (post_id, author_avatar_id, encounter_id, did, aftermath, appearance_preset_id, display_name, posted_at)
      SELECT ?1, a.avatar_id, e.encounter_id, ?2, ?3, a.preset_id, a.display_name, ?4
      FROM avatars AS a
        JOIN encounter_participants AS p ON p.avatar_id = a.avatar_id
        JOIN encounters AS e ON e.encounter_id = p.encounter_id
      WHERE a.avatar_id = ?5 AND e.status = 'failed' AND e.failure_reason = 'no_partner' AND e.on_board = 1
        AND p.encounter_id = (
          SELECT latest.encounter_id FROM encounter_participants AS latest
          WHERE latest.avatar_id = ?5 ORDER BY latest.joined_at DESC, latest.encounter_id DESC LIMIT 1
        )
        AND NOT EXISTS (SELECT 1 FROM board_posts AS posted WHERE posted.encounter_id = e.encounter_id)
      ON CONFLICT DO NOTHING RETURNING post_id`,
    )
    .bind(
      postId,
      post.did,
      post.aftermath,
      new Date().toISOString(),
      authorAvatarId,
    )
    .first<{ post_id: string }>();
  return inserted === null ? null : postId;
};

/**
 * 閲覧者がいままでに送った発言と貼った貼り紙を、すべて腐らせる (ADR-033)。掲示板に出さず、だれも持ち帰れなくなる。
 * すでにほかの猫が持ち帰った発見は消さない。これからの会話と貼り紙は、また載る。
 *
 * @example
 * await withdrawFromBoard(env.DB, avatar.avatarId);
 */
export const withdrawFromBoard = async (db: D1Database, avatarId: AvatarId) => {
  await db
    .prepare("UPDATE avatars SET board_withdrawn_at = ? WHERE avatar_id = ?")
    .bind(new Date().toISOString(), avatarId)
    .run();
};

type BoardDiscoveryRow = {
  discovery_id: string;
  for_avatar_id: string;
  title: string;
  summary: string;
  is_sample: number;
  created_at: string;
};

/**
 * 閲覧者が掲示板から持ち帰った発見を、持ち帰った順に返す。ほかの人の発見は返さない。
 *
 * @example
 * const boardDiscoveries = await listBoardDiscoveries(env.DB, avatar.avatarId);
 */
export const listBoardDiscoveries = async (
  db: D1Database,
  viewerAvatarId: AvatarId,
) => {
  const { results } = await db
    .prepare(
      `SELECT discovery_id, for_avatar_id, title, summary, evidence_sample_id IS NOT NULL AS is_sample, created_at
      FROM board_discoveries WHERE for_avatar_id = ? ORDER BY created_at, discovery_id`,
    )
    .bind(viewerAvatarId)
    .all<BoardDiscoveryRow>();
  return results.map((row) =>
    BoardDiscoverySchema.parse({
      id: row.discovery_id,
      forAvatarId: row.for_avatar_id,
      title: row.title,
      summary: row.summary,
      origin: row.is_sample === 1 ? "sample" : "board",
      createdAt: row.created_at,
    }),
  );
};

type UnshownRow = {
  id: string;
  title: string;
  summary: string;
  is_sample: number;
};

/**
 * 閲覧者が掲示板から持ち帰り、まだご主人に見せていない発見を、新しい順に limit 件まで返す (ADR-033)。
 * 出会いの発見と同じく、OUTING_WINDOW_HOURS 時間より前に持ち帰ったものは入れない (ADR-034)。
 *
 * @example
 * const unshown = await listUnshownBoardDiscoveries(env.DB, avatar.avatarId, 5);
 */
export const listUnshownBoardDiscoveries = async (
  db: D1Database,
  viewerAvatarId: AvatarId,
  limit: number,
) => {
  const { results } = await db
    .prepare(
      `SELECT discovery_id AS id, title, summary, evidence_sample_id IS NOT NULL AS is_sample
      FROM board_discoveries
      WHERE for_avatar_id = ? AND relevance IS NULL AND created_at > ?
      ORDER BY created_at DESC, discovery_id DESC LIMIT ?`,
    )
    .bind(viewerAvatarId, outingCutoff(new Date()), limit)
    .all<UnshownRow>();
  return results.toReversed().map(({ id, title, summary, is_sample }) => ({
    id,
    title,
    summary,
    origin: is_sample === 1 ? ("sample" as const) : ("board" as const),
  }));
};
