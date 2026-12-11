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

// KV の list は結果がそろうまで遅れるので、つないだ直後はいまの接続が一覧に出ないことがある。
// そのときは、いまの接続をいちばんあとにつないだものとみなし、どの接続も取り消せないようにする。
const currentCreatedAtOf = (grants: GrantSummary[], viewer: Viewer) =>
  grants.find((grant) => grant.id === viewer.grantId)?.createdAt ??
  Number.POSITIVE_INFINITY;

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
 * current は、いまツールを呼んでいる接続かどうか。revocable は、revokeConnection で取り消せるかどうか。
 *
 * @example
 * const connections = await listConnections(oauth, viewer);
 * connections[0]; // => { connectionId: "…", clientName: "Claude", connectedAt: "2026-12-11T…", current: true }
 */
export const listConnections = async (oauth: OAuthHelpers, viewer: Viewer) => {
  const grants = await listAllGrants(oauth, await grantUserId(viewer.ownerId));
  const currentCreatedAt = currentCreatedAtOf(grants, viewer);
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
      revocable: grant.createdAt > currentCreatedAt,
    }));
};

export type RevokeConnectionResult =
  | { ok: true }
  | { ok: false; reason: "current" | "older" | "not_found" };

/**
 * 閲覧者のユーザーにつながっている接続を取り消す。取り消した端末やホストは、次のリクエストからツールを呼べなくなる。
 * いまツールを呼んでいる接続は取り消さない。最後の 1 つを取り消して、だれもこのユーザーに戻れなくなるのを防ぐため。
 * いまの接続より前に (同じ秒も含む) つないだ接続も取り消さない。共有のコードを手に入れた人が、持ち主の元の接続を取り消して締め出せないようにするため。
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
  const target = grants.find((grant) => grant.id === connectionId);
  if (target === undefined) {
    return { ok: false, reason: "not_found" };
  }
  if (target.createdAt <= currentCreatedAtOf(grants, viewer)) {
    return { ok: false, reason: "older" };
  }
  await oauth.revokeGrant(connectionId, userId);
  return { ok: true };
};
