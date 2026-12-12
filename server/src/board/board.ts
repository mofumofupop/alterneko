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
 * ?1 の猫が読める掲示板の文。?2 は腐る時刻の区切り、?3 は腐る猫の数。腐ったかは読むたびに SQL で決め、定期処理は置かない (ADR-016 と同じ)。
 * 発言が載るのは、掲示板に載せる出会い (on_board) で、発見の根拠に選ばれたものだけ。7 日は発見が送られた時刻から数える。
 * 読む猫が参加した出会いの発言は、もう直接聞いて持ち帰ってもいるので出さない。unsafe で終えた出会いの発言も出さない (ADR-032)。
 * 書いた猫が withdraw_from_board を呼んだ時刻までに書いた文も出さない。
 */
const BOARD_ENTRIES = `WITH lines AS (
  SELECT ev.event_id AS evidence_id, 'line' AS kind, ev.text AS body, NULL AS aftermath, d.created_at AS boarded_at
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
), posts AS (
  SELECT bp.post_id AS evidence_id, 'post' AS kind, bp.did AS body, bp.aftermath, bp.posted_at AS boarded_at
  FROM board_posts AS bp JOIN avatars AS author ON author.avatar_id = bp.author_avatar_id
  WHERE bp.author_avatar_id <> ?1 AND bp.posted_at > ?2
    AND (author.board_withdrawn_at IS NULL OR bp.posted_at > author.board_withdrawn_at)
), entries AS (
  SELECT l.*, (
    SELECT COUNT(DISTINCT bd.for_avatar_id) FROM board_discoveries AS bd WHERE bd.evidence_event_id = l.evidence_id
  ) AS takers FROM lines AS l
  UNION ALL
  SELECT p.*, (
    SELECT COUNT(DISTINCT bd.for_avatar_id) FROM board_discoveries AS bd WHERE bd.evidence_post_id = p.evidence_id
  ) AS takers FROM posts AS p
)
SELECT evidence_id, kind, body, aftermath FROM entries WHERE takers < ?3`;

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

/**
 * 閲覧者が読める掲示板の文を BOARD_READ_COUNT 件返す。持ち帰られた猫の少ない順、同じなら新しい順 (ADR-033)。
 * 本物の文が足りないときだけ、足りない分を見本から無作為に足す。見本は腐らせない。
 * 同じ文を何度読んでも、持ち帰ったことがあっても、腐るまでは出す。
 *
 * @example
 * const entries = await readBoard(env.DB, avatar.avatarId);
 */
export const readBoard = async (db: D1Database, readerAvatarId: AvatarId) => {
  const { results } = await db
    .prepare(
      `${BOARD_ENTRIES} ORDER BY takers, boarded_at DESC, evidence_id LIMIT ?4`,
    )
    .bind(
      readerAvatarId,
      rotCutoff(new Date()),
      BOARD_ROT_TAKERS,
      BOARD_READ_COUNT,
    )
    .all<EntryRow>();
  const entries = results.map(toEntry);
  const samples = BOARD_SAMPLES.map((sample) => ({
    sample,
    order: Math.random(),
  }))
    .toSorted((a, b) => a.order - b.order)
    .slice(0, BOARD_READ_COUNT - entries.length)
    .map(({ sample }) => toSampleEntry(sample));
  return [...entries, ...samples];
};

/** 閲覧者がいま読める文を、evidenceId で 1 件探す。腐ったか、読めない文なら null */
const findBoardEntry = async (
  db: D1Database,
  readerAvatarId: AvatarId,
  evidenceId: string,
) => {
  const sample = BOARD_SAMPLES.find(({ id }) => id === evidenceId);
  if (sample !== undefined) {
    return toSampleEntry(sample);
  }
  const row = await db
    .prepare(`${BOARD_ENTRIES} AND evidence_id = ?4`)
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
 * 根拠は、いま閲覧者が read_board で読める文に限る。腐った文、自分の会話の発言、自分の貼り紙からは持ち帰れない。
 * 同じ猫が同じ文から何度持ち帰ってもよい。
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
  await db
    .prepare(
      `INSERT INTO board_discoveries
        (discovery_id, for_avatar_id, evidence_event_id, evidence_post_id, evidence_sample_id, title, summary, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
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
    .run();
  return { ok: true, discoveryId, isSample: entry.kind === "sample" } as const;
};

/**
 * 貼り紙を貼る (ADR-033)。表示名と外見は貼った時点のものを写す。
 * 文字数と、連絡先や内部の ID が入っていないかは、呼ぶ側で確かめてから渡す。
 *
 * @example
 * await postToBoard(env.DB, avatarId, { did: "…", aftermath: null });
 */
export const postToBoard = async (
  db: D1Database,
  authorAvatarId: AvatarId,
  post: { did: string; aftermath: string | null },
) => {
  const postId = `post_${crypto.randomUUID()}`;
  await db
    .prepare(
      `INSERT INTO board_posts (post_id, author_avatar_id, did, aftermath, appearance_preset_id, display_name, posted_at)
      SELECT ?, avatar_id, ?, ?, preset_id, display_name, ? FROM avatars WHERE avatar_id = ?`,
    )
    .bind(
      postId,
      post.did,
      post.aftermath,
      new Date().toISOString(),
      authorAvatarId,
    )
    .run();
  return postId;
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
