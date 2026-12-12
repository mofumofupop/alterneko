import { type AvatarId, DiscoverySchema } from "@alterneko/contracts";
import { OUTING_WINDOW_HOURS, PARTNER_LIMIT } from "../conversation/limits.ts";

/**
 * 見せ終えた発見 (d) の条件。show_discoveries に渡すと relevance が入るので、空なら見せていない (ADR-034)。
 * 同じ相手の発見は一緒に見せられないので (ADR-014)、その相手のもっと新しい発見を見せてあれば、古い発見は済んだことにする。
 */
export const IS_SETTLED_DISCOVERY = `(d.relevance IS NOT NULL OR EXISTS (
  SELECT 1 FROM discoveries AS shown
  WHERE shown.for_avatar_id = d.for_avatar_id AND shown.source_avatar_id = d.source_avatar_id
    AND shown.relevance IS NOT NULL AND shown.created_at >= d.created_at
))`;

/**
 * 今回のお出かけのこととして扱う、いちばん古い時刻。人数と、同じ相手と組まない条件で同じ区切りを使う (ADR-034)。
 *
 * @example
 * outingCutoff(new Date("2026-12-12T00:00:00.000Z")); // => "2026-12-11T00:00:00.000Z"
 */
export const outingCutoff = (now: Date) =>
  new Date(now.getTime() - OUTING_WINDOW_HOURS * 60 * 60 * 1000).toISOString();

const PendingDiscoverySchema = DiscoverySchema.pick({
  id: true,
  title: true,
  summary: true,
});

type PendingRow = {
  id: string;
  title: string;
  summary: string;
  source_avatar_id: string;
  started_at: string;
};

/**
 * 閲覧者がまだご主人に見せていない発見を、相手 1 人につき新しい 1 件、最大 PARTNER_LIMIT 件、出会った順に返す。
 * OUTING_WINDOW_HOURS 時間より前に送った発見は入れない。件数が、今回のお出かけで話した人数になる (ADR-034)。
 *
 * @example
 * const pending = await listPendingDiscoveries(env.DB, avatar.avatarId);
 * pending.length; // => 今回話した人数
 */
export const listPendingDiscoveries = async (
  db: D1Database,
  viewerAvatarId: AvatarId,
) => {
  const { results } = await db
    .prepare(
      `SELECT d.discovery_id AS id, d.title, d.summary, d.source_avatar_id, e.started_at
      FROM discoveries AS d JOIN encounters AS e USING (encounter_id)
      WHERE d.for_avatar_id = ? AND d.created_at > ? AND NOT ${IS_SETTLED_DISCOVERY}
        AND NOT EXISTS (
          SELECT 1 FROM discoveries AS newer
          WHERE newer.for_avatar_id = d.for_avatar_id AND newer.source_avatar_id = d.source_avatar_id
            AND (newer.created_at, newer.discovery_id) > (d.created_at, d.discovery_id)
        )
      ORDER BY d.created_at DESC LIMIT ?`,
    )
    .bind(viewerAvatarId, outingCutoff(new Date()), PARTNER_LIMIT)
    .all<PendingRow>();
  // 時刻は ISO 形式なので、文字列のまま比べれば時刻の順になる。localeCompare は最初の 1 回が重く、CPU 時間の上限に響く。
  return results
    .toSorted((a, b) => (a.started_at < b.started_at ? -1 : 1))
    .map(({ id, title, summary }) =>
      PendingDiscoverySchema.parse({ id, title, summary }),
    );
};

/** まだご主人に見せていない発見。summary には相手の猫の発言の引用が入る */
export type PendingDiscovery = Awaited<
  ReturnType<typeof listPendingDiscoveries>
>[number];
