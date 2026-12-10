import { type OwnerId, OwnerIdSchema } from "@alterneko/contracts";
import type { AuthInfo } from "@modelcontextprotocol/server";

/** ツールを呼んだ本人。ownerId は内部の ID なので、ツールの結果に入れない */
export type Viewer = { ownerId: OwnerId };

/**
 * 認証の情報から、ツールを呼んだ本人を決める。
 *
 * index.ts が OAuthProvider の検証したトークンの props から authInfo.extra.ownerId を入れて渡す。
 * OAuthProvider がトークンのないリクエストを 401 で返すので、ここに authInfo なしで来ることはない。
 * 来たときは開発用のユーザーに落とさず、例外にする (全員が同じデータを読み書きしないようにするため)。
 *
 * @example
 * const viewer = resolveViewer(ctx.authInfo);
 * viewer.ownerId; // => "own_0f8fad5b-…"
 */
export const resolveViewer = (authInfo: AuthInfo | undefined): Viewer => {
  const ownerId = OwnerIdSchema.safeParse(authInfo?.extra?.ownerId);
  if (!ownerId.success) {
    throw new Error("認証されたユーザーの ownerId がない");
  }
  return { ownerId: ownerId.data };
};
