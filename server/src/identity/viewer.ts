import { type OwnerId, OwnerIdSchema } from "@alterneko/contracts";
import type { AuthInfo } from "@modelcontextprotocol/server";

/** ツールを呼んだ本人。ownerId は内部の ID なので、ツールの結果に入れない */
export type Viewer = { ownerId: OwnerId };

const DEVELOPMENT_VIEWER: Viewer = {
  ownerId: OwnerIdSchema.parse("dev-owner"),
};

/**
 * 認証の情報から、ツールを呼んだ本人を決める。
 *
 * いまは index.ts が mcpHandler.fetch に authInfo を渡していないので、authInfo はいつも undefined になる。
 * そのため #4 (OAuth) ができるまでは、全員を開発用の同じユーザーとして扱う。
 * #4 では 2 か所を変える。index.ts で検証したトークンから authInfo を作って fetch に渡し、
 * この関数で authInfo から ownerId を取り出す。authInfo がなければ dev-owner にせず拒否する。
 *
 * @example
 * const viewer = resolveViewer(ctx.authInfo);
 * viewer.ownerId; // => "dev-owner" (#4 まで)
 */
export const resolveViewer = (_authInfo: AuthInfo | undefined) =>
  DEVELOPMENT_VIEWER;
