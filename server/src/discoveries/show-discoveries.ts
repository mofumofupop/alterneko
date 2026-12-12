import {
  type AvatarId,
  DiscoveryCollectionSchema,
  type DiscoveryId,
} from "@alterneko/contracts";

import { displayPalette } from "../identity/avatar-manifest.ts";
type ShownRow = {
  discovery_id: string;
  encounter_id: string;
  source_avatar_id: string;
  title: string;
  summary: string;
  source_preset_id: string | null;
  source_display_name: string | null;
};

type BoardShownRow = {
  discovery_id: string;
  title: string;
  summary: string;
  is_sample: number;
  source_avatar_id: string | null;
  source_preset_id: string | null;
  source_display_name: string | null;
};

type ShowItem = { discoveryId: DiscoveryId; relevance: string };

const duplicatesOf = (values: string[]) =>
  values.filter((value, index) => values.indexOf(value) !== index);

/**
 * 閲覧者に持ち帰った発見を、ホストの LLM が書いた relevance と合わせて DiscoveryCollection にする (ADR-008)。
 * relevance は閲覧者の発見の行に保存し、呼ばれるたびに上書きする。並びは出会った順 (ADR-014)。
 * 相手の表示名と外見は出会いに入ったときのもの、本人の外見は呼んだ時点のもの (ADR-018、ADR-037)。
 * 掲示板から持ち帰った発見も受け取り、出会いの発見のあとに持ち帰った順で並べる。書いた猫の表示名と外見は、その文を書いたときのもの (ADR-033)。
 * 閲覧者が次の相手を探している途中 (waiting) なら、その出会いを canceled にする (ADR-034)。
 * 閲覧者の発見でない ID があれば not_found、出会いの発見に同じ出会いか同じ相手のものが 2 件あれば invalid_input を返し、何も保存しない。
 *
 * @example
 * const result = await showDiscoveries(env.DB, avatarId, [{ discoveryId, relevance: "…" }]);
 * if (!result.ok) return failWith({ code: result.reason, message: result.message });
 */
export const showDiscoveries = async (
  db: D1Database,
  viewerAvatarId: AvatarId,
  items: ShowItem[],
) => {
  const ids = items.map((item) => item.discoveryId);
  const [shownResult, boardResult, viewerResult] = await db.batch([
    db
      .prepare(
        `SELECT d.discovery_id, d.encounter_id, d.source_avatar_id, d.title, d.summary,
          source.appearance_preset_id AS source_preset_id, source.display_name AS source_display_name
        FROM discoveries AS d
        JOIN encounters AS e USING (encounter_id)
        JOIN encounter_participants AS source
          ON source.encounter_id = d.encounter_id AND source.avatar_id = d.source_avatar_id
        WHERE d.for_avatar_id = ? AND d.discovery_id IN (SELECT value FROM json_each(?))
        ORDER BY e.started_at, d.encounter_id`,
      )
      .bind(viewerAvatarId, JSON.stringify(ids)),
    // 発言なら出会いに入ったときの、貼り紙なら貼ったときの表示名と外見。見本には猫がいない。
    db
      .prepare(
        `SELECT bd.discovery_id, bd.title, bd.summary, bd.evidence_sample_id IS NOT NULL AS is_sample,
          COALESCE(speaker.avatar_id, bp.author_avatar_id) AS source_avatar_id,
          COALESCE(speaker.appearance_preset_id, bp.appearance_preset_id) AS source_preset_id,
          COALESCE(speaker.display_name, bp.display_name) AS source_display_name
        FROM board_discoveries AS bd
          LEFT JOIN events AS ev ON ev.event_id = bd.evidence_event_id
          LEFT JOIN encounter_participants AS speaker
            ON speaker.encounter_id = ev.encounter_id AND speaker.avatar_id = ev.author_avatar_id
          LEFT JOIN board_posts AS bp ON bp.post_id = bd.evidence_post_id
        WHERE bd.for_avatar_id = ? AND bd.discovery_id IN (SELECT value FROM json_each(?))
        ORDER BY bd.created_at, bd.discovery_id`,
      )
      .bind(viewerAvatarId, JSON.stringify(ids)),
    db
      .prepare("SELECT preset_id FROM avatars WHERE avatar_id = ?")
      .bind(viewerAvatarId),
  ]);
  const rows = shownResult.results as ShownRow[];
  const boardRows = boardResult.results as BoardShownRow[];

  // ほかの人の発見は、あるかどうかも見せない。
  const found = new Set([...rows, ...boardRows].map((row) => row.discovery_id));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length > 0) {
    return {
      ok: false,
      reason: "not_found",
      message: `閲覧者に持ち帰った発見ではない discoveryId: ${missing.join(", ")}。get_discoveries で発見を取り直す`,
    } as const;
  }
  const sameEncounter = duplicatesOf(rows.map((row) => row.encounter_id));
  if (sameEncounter.length > 0) {
    return {
      ok: false,
      reason: "invalid_input",
      message: `同じ出会いの発見が 2 件以上ある (encounterId: ${[...new Set(sameEncounter)].join(", ")})。出会い 1 回につき 1 件にして渡す`,
    } as const;
  }
  const samePartner = new Set(
    duplicatesOf(rows.map((row) => row.source_avatar_id)),
  );
  if (samePartner.size > 0) {
    const clashing = rows
      .filter((row) => samePartner.has(row.source_avatar_id))
      .map((row) => row.discovery_id);
    return {
      ok: false,
      reason: "invalid_input",
      message: `同じ相手の発見が 2 件以上ある (discoveryId: ${clashing.join(", ")})。相手 1 人につき 1 件にして渡し、ほかの相手の発見とまとめない`,
    } as const;
  }

  const relevanceById = new Map<string, string>(
    items.map((item) => [item.discoveryId, item.relevance]),
  );
  const viewer = (viewerResult.results as { preset_id: string }[])[0];
  // relevance は見せた印にもなるので (ADR-034)、結果を組み立てられたときだけ保存する。
  const collection = DiscoveryCollectionSchema.parse({
    viewerAvatar: { appearancePresetId: displayPalette(viewer?.preset_id) },
    discoveries: [
      ...rows.map((row) => ({
        id: row.discovery_id,
        content: { title: row.title, summary: row.summary },
        sourceAvatar: {
          avatarId: row.source_avatar_id,
          displayName: row.source_display_name,
          appearancePresetId: displayPalette(row.source_preset_id),
        },
        origin: "encounter",
        relevance: { summary: relevanceById.get(row.discovery_id) },
      })),
      ...boardRows.map((row) => ({
        id: row.discovery_id,
        content: { title: row.title, summary: row.summary },
        relevance: { summary: relevanceById.get(row.discovery_id) },
        ...(row.is_sample === 1
          ? { origin: "sample" }
          : {
              origin: "board",
              sourceAvatar: {
                avatarId: row.source_avatar_id,
                displayName: row.source_display_name,
                appearancePresetId: displayPalette(row.source_preset_id),
              },
            }),
      })),
    ],
  });
  const boardIds = new Set(boardRows.map((row) => row.discovery_id));
  await db.batch([
    ...items.map((item) =>
      db
        .prepare(
          boardIds.has(item.discoveryId)
            ? "UPDATE board_discoveries SET relevance = ? WHERE discovery_id = ? AND for_avatar_id = ?"
            : "UPDATE discoveries SET relevance = ? WHERE discovery_id = ? AND for_avatar_id = ?",
        )
        .bind(item.relevance, item.discoveryId, viewerAvatarId),
    ),
    // 次の相手を探している途中で帰ってきたら、探すのをやめる。残すと、もう動かない猫とほかの猫が組まれる (ADR-034)。
    db
      .prepare(
        `UPDATE encounters SET status = 'canceled', ended_at = ?
        WHERE status = 'waiting' AND encounter_id IN (
          SELECT encounter_id FROM encounter_participants WHERE avatar_id = ?
        )`,
      )
      .bind(new Date().toISOString(), viewerAvatarId),
  ]);
  return { ok: true, collection } as const;
};
