import type {
  GrantSummary,
  OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import { GrantMetadataSchema, grantUserId } from "./grants.ts";
import type { Viewer } from "./viewer.ts";

// クライアントの名前と ID はクライアントが自分で決める値なので、長いまま一覧に入れない。
const CLIENT_NAME_MAX_LENGTH = 64;
const truncateClientName = (name: string) =>
  [...name].slice(0, CLIENT_NAME_MAX_LENGTH).join("");

const listAllGrants = async (
  oauth: OAuthHelpers,
  userId: string,
  cursor?: string,
): Promise<GrantSummary[]> => {
  const page = await oauth.listUserGrants(userId, { cursor });
  return page.cursor === undefined
    ? page.items
    : [...page.items, ...(await listAllGrants(oauth, userId, page.cursor))];
};

/**
 * 閲覧者のユーザーにつながっている端末やホスト (OAuth のグラント) を、つないだ順に返す (ADR-012)。
 * current は、いまツールを呼んでいる接続かどうか。
 *
 * @example
 * const connections = await listConnections(oauth, viewer);
 * connections[0]; // => { connectionId: "…", clientName: "Claude", connectedAt: "2026-12-11T…", current: true }
 */
export const listConnections = async (oauth: OAuthHelpers, viewer: Viewer) => {
  const grants = await listAllGrants(oauth, await grantUserId(viewer.ownerId));
  return grants
    .toSorted((a, b) => a.createdAt - b.createdAt)
    .map((grant) => ({
      connectionId: grant.id,
      // 名前を登録していないクライアントは、クライアントの ID (CIMD なら URL) で見分ける。
      clientName: truncateClientName(
        GrantMetadataSchema.parse(grant.metadata).clientName ?? grant.clientId,
      ),
      connectedAt: new Date(grant.createdAt * 1000).toISOString(),
      current: grant.id === viewer.grantId,
    }));
};

export type RevokeConnectionResult =
  | { ok: true }
  | { ok: false; reason: "current" | "not_found" };

/**
 * 閲覧者のユーザーにつながっている接続を取り消す。取り消した端末やホストは、次のリクエストからツールを呼べなくなる。
 * いまツールを呼んでいる接続は取り消さない。最後の 1 つを取り消して、だれもこのユーザーに戻れなくなるのを防ぐため。
 *
 * @example
 * const result = await revokeConnection(oauth, viewer, connectionId);
 * if (!result.ok) result.reason; // => "current"
 */
export const revokeConnection = async (
  oauth: OAuthHelpers,
  viewer: Viewer,
  connectionId: string,
): Promise<RevokeConnectionResult> => {
  if (connectionId === viewer.grantId) {
    return { ok: false, reason: "current" };
  }
  const userId = await grantUserId(viewer.ownerId);
  const grants = await listAllGrants(oauth, userId);
  if (!grants.some((grant) => grant.id === connectionId)) {
    return { ok: false, reason: "not_found" };
  }
  await oauth.revokeGrant(connectionId, userId);
  return { ok: true };
};
