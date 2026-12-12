import {
  type AvatarId,
  type DiscoveryReport,
  DiscoveryReportSchema,
  type EncounterId,
  type EventId,
} from "@alterneko/contracts";
import { listBoardDiscoveries } from "../board/board.ts";
import { getEncounter } from "../encounters/encounters.ts";
import { partnerMessages } from "../encounters/turns.ts";

type DiscoveryRow = {
  discovery_id: string;
  encounter_id: string;
  for_avatar_id: string;
  source_avatar_id: string;
  title: string;
  summary: string;
  verification: string;
  created_at: string;
};

type EvidenceRow = { discovery_id: string; event_id: string };

const encounterIdsOf = (result: D1Result) =>
  (result.results as { encounter_id: string }[]).map((row) => row.encounter_id);

/** 閲覧者に持ち帰った発見と、会話を終えたのにまだ発見を送っていない出会い、まだ終わっていない出会い */
export type DiscoveryListing = {
  report: DiscoveryReport;
  unsubmittedEncounterIds: string[];
  ongoingEncounterIds: string[];
};

const readDiscoveries = async (
  db: D1Database,
  viewerAvatarId: AvatarId,
  encounterId: EncounterId | undefined,
): Promise<DiscoveryListing> => {
  // encounterId を省いたときは、NULL との比較ですべての出会いを対象にする。
  const encounterFilter = "(?2 IS NULL OR d.encounter_id = ?2)";
  const [discoveryResult, evidenceResult, unsubmittedResult, ongoingResult] =
    await db.batch([
      db
        .prepare(
          `SELECT d.discovery_id, d.encounter_id, d.for_avatar_id, d.source_avatar_id,
          d.title, d.summary, d.verification, d.created_at
        FROM discoveries AS d JOIN encounters AS e USING (encounter_id)
        WHERE d.for_avatar_id = ?1 AND ${encounterFilter}
        ORDER BY e.started_at, d.created_at`,
        )
        .bind(viewerAvatarId, encounterId ?? null),
      db
        .prepare(
          `SELECT de.discovery_id, de.event_id
        FROM discovery_evidence AS de
          JOIN discoveries AS d USING (discovery_id)
          JOIN events AS ev ON ev.event_id = de.event_id
        WHERE d.for_avatar_id = ?1 AND ${encounterFilter}
        ORDER BY ev.sequence`,
        )
        .bind(viewerAvatarId, encounterId ?? null),
      // unsafe で終わった出会いは、終えられた側にも送るよう催促しない。送るかは会話の終わりの案内で選ばせる (ADR-032)。
      db
        .prepare(
          `SELECT p.encounter_id FROM encounter_participants AS p JOIN encounters AS e USING (encounter_id)
        WHERE p.avatar_id = ?1 AND (?2 IS NULL OR p.encounter_id = ?2)
          AND e.status = 'completed' AND p.discoveries_submitted_at IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM events AS ev
            WHERE ev.encounter_id = p.encounter_id AND ev.end_reason = 'unsafe'
          )
        ORDER BY e.started_at`,
        )
        .bind(viewerAvatarId, encounterId ?? null),
      // 期限切れの waiting や active は、get_encounter を呼んだときに failed になるので、ここでは片付けない。
      db
        .prepare(
          `SELECT p.encounter_id FROM encounter_participants AS p JOIN encounters AS e USING (encounter_id)
        WHERE p.avatar_id = ?1 AND (?2 IS NULL OR p.encounter_id = ?2)
          AND e.status IN ('waiting', 'active')
        ORDER BY e.started_at`,
        )
        .bind(viewerAvatarId, encounterId ?? null),
    ]);
  const evidence = new Map<string, string[]>();
  for (const row of evidenceResult.results as EvidenceRow[]) {
    evidence.set(row.discovery_id, [
      ...(evidence.get(row.discovery_id) ?? []),
      row.event_id,
    ]);
  }
  const rows = discoveryResult.results as DiscoveryRow[];
  // 掲示板の発見は出会いに結び付かないので、出会いを指定したときは入れない (ADR-033)。
  const boardDiscoveries =
    encounterId === undefined
      ? await listBoardDiscoveries(db, viewerAvatarId)
      : [];
  return {
    report: DiscoveryReportSchema.parse({
      viewerAvatarId,
      discoveries: rows.map((row) => ({
        id: row.discovery_id,
        encounterId: row.encounter_id,
        forAvatarId: row.for_avatar_id,
        title: row.title,
        summary: row.summary,
        sourceAvatarId: row.source_avatar_id,
        evidenceEventIds: evidence.get(row.discovery_id) ?? [],
        verification: row.verification,
        createdAt: row.created_at,
      })),
      boardDiscoveries,
    }),
    unsubmittedEncounterIds: encounterIdsOf(unsubmittedResult),
    ongoingEncounterIds: encounterIdsOf(ongoingResult),
  };
};

/**
 * 閲覧者に持ち帰った発見を、出会った順 (出会いの startedAt の昇順) に返す。ほかの人に持ち帰った発見は返さない。
 * encounterId を省いたときは、掲示板から持ち帰った発見も boardDiscoveries に入れる (ADR-033)。
 * encounterId を渡したとき、閲覧者が参加していない出会いなら null を返す。
 *
 * @example
 * const listing = await listDiscoveries(env.DB, avatar.avatarId);
 * listing?.report.discoveries; // => [{ id: "disc_…", … }]
 */
export const listDiscoveries = async (
  db: D1Database,
  viewerAvatarId: AvatarId,
  encounterId?: EncounterId,
) => {
  if (
    encounterId !== undefined &&
    (await getEncounter(db, viewerAvatarId, encounterId)) === null
  ) {
    return null;
  }
  return readDiscoveries(db, viewerAvatarId, encounterId);
};

const EVIDENCE_CONFLICT =
  /UNIQUE constraint failed: discovery_evidence\.event_id/;

/** submit_discoveries で送る発見 1 件。id、出所、時刻などはサーバーが決める */
export type SubmittedDiscovery = {
  title: string;
  summary: string;
  evidenceEventIds: EventId[];
};

/**
 * 会話を終えた出会いから、閲覧者に持ち帰る発見を 1 件保存する (ADR-009、ADR-014)。
 * 根拠は、同じ出会いで相手が送った発言で、まだほかの発見の根拠に使っていないものに限る。
 * 根拠を確かめるのは ID だけなので、verification は unverified で保存する。
 *
 * @example
 * const result = await submitDiscovery(env.DB, avatarId, encounterId, { title, summary, evidenceEventIds });
 * if (!result.ok) return failWith({ code: result.reason, message: "…" });
 */
export const submitDiscovery = async (
  db: D1Database,
  viewerAvatarId: AvatarId,
  encounterId: EncounterId,
  discovery: SubmittedDiscovery,
) => {
  const conversation = await getEncounter(db, viewerAvatarId, encounterId);
  if (conversation === null) {
    return { ok: false, reason: "not_found" } as const;
  }
  const { summary, viewerSeat, events } = conversation;
  if (summary.status !== "completed") {
    return { ok: false, reason: "encounter_not_completed" } as const;
  }
  if (summary.discoveriesSubmitted === true) {
    return { ok: false, reason: "already_submitted" } as const;
  }
  if (conversation.endedUnsafeBy === "self") {
    return { ok: false, reason: "ended_unsafe_by_self" } as const;
  }
  const evidenceIds = discovery.evidenceEventIds;
  if (new Set(evidenceIds).size !== evidenceIds.length) {
    return { ok: false, reason: "duplicate_evidence" } as const;
  }
  const partnerEventIds = new Set<string>(
    partnerMessages(viewerSeat, events).map((message) => message.eventId),
  );
  if (evidenceIds.some((eventId) => !partnerEventIds.has(eventId))) {
    return { ok: false, reason: "not_partner_message" } as const;
  }
  const used = await db
    .prepare(
      "SELECT 1 FROM discovery_evidence WHERE event_id IN (SELECT value FROM json_each(?)) LIMIT 1",
    )
    .bind(JSON.stringify(evidenceIds))
    .first();
  if (used !== null) {
    // 同じ人の別の呼び出しが、読んだあとに同じ根拠で先に送っていたなら、使い回しではなく送り済みとして返す。
    const submitted = await db
      .prepare(
        "SELECT 1 FROM encounter_participants WHERE encounter_id = ? AND avatar_id = ? AND discoveries_submitted_at IS NOT NULL",
      )
      .bind(encounterId, viewerAvatarId)
      .first();
    return {
      ok: false,
      reason:
        submitted === null ? "evidence_already_used" : "already_submitted",
    } as const;
  }
  const source = summary.participants.find(
    (participant) => participant.avatarId !== viewerAvatarId,
  );
  if (source === undefined) {
    throw new Error(`completed の出会い ${encounterId} に相手がいない`);
  }

  const discoveryId = `disc_${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();
  // 読んでから書くまでに、同じ人の別の呼び出しが先に送っていることがある。
  // 送った印 (discoveries_submitted_at) がまだないときだけ発見を作り、作れたときだけ印と根拠を書く。
  const batch = db.batch([
    db
      .prepare(
        `INSERT INTO discoveries (discovery_id, encounter_id, for_avatar_id, source_avatar_id, title, summary, verification, created_at)
        SELECT ?1, ?2, ?3, ?4, ?5, ?6, 'unverified', ?7 FROM encounter_participants
        WHERE encounter_id = ?2 AND avatar_id = ?3 AND discoveries_submitted_at IS NULL
        RETURNING discovery_id`,
      )
      .bind(
        discoveryId,
        encounterId,
        viewerAvatarId,
        source.avatarId,
        discovery.title,
        discovery.summary,
        nowIso,
      ),
    db
      .prepare(
        `UPDATE encounter_participants SET discoveries_submitted_at = ?1
        WHERE encounter_id = ?2 AND avatar_id = ?3 AND discoveries_submitted_at IS NULL
          AND EXISTS (SELECT 1 FROM discoveries WHERE discovery_id = ?4)`,
      )
      .bind(nowIso, encounterId, viewerAvatarId, discoveryId),
    db
      .prepare(
        `INSERT INTO discovery_evidence (discovery_id, event_id)
        SELECT ?1, value FROM json_each(?2)
        WHERE EXISTS (SELECT 1 FROM discoveries WHERE discovery_id = ?1)`,
      )
      .bind(discoveryId, JSON.stringify(evidenceIds)),
  ]);
  // 確かめてから書くまでに同じ発言がほかの発見の根拠に使われると、0004 の UNIQUE で batch ごと取り消される。
  const inserted = await batch.then(
    ([first]) => first,
    (error: unknown) => {
      if (EVIDENCE_CONFLICT.test(String(error))) {
        return null;
      }
      throw error;
    },
  );
  if (inserted === null) {
    return { ok: false, reason: "evidence_already_used" } as const;
  }
  if (inserted.results.length === 0) {
    return { ok: false, reason: "already_submitted" } as const;
  }
  return {
    ok: true,
    listing: await readDiscoveries(db, viewerAvatarId, encounterId),
  } as const;
};
