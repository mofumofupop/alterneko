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
 * #4 (OAuth) ができるまでは authInfo が来ないので、全員を開発用の同じユーザーとして扱う。
 * #4 では authInfo から ownerId を取り出すように、この関数の中身だけを書き換える。
 *
 * @example
 * const viewer = resolveViewer(ctx.authInfo);
 * viewer.ownerId; // => "dev-owner" (#4 まで)
 */
export const resolveViewer = (_authInfo: AuthInfo | undefined) =>
  DEVELOPMENT_VIEWER;
