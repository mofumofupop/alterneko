import type { OAuthHelpers } from "@cloudflare/workers-oauth-provider";
import type { Viewer } from "../identity/viewer.ts";

/**
 * ツールのハンドラーが使うもの。リクエストごとに作り、ドメインごとの register 関数に渡す。
 *
 * @example
 * registerAvatarTools(server, { env, viewer: resolveViewer(ctx.authInfo), oauth });
 */
export type ToolContext = {
  env: Env;
  viewer: Viewer;
  /** 接続の一覧と取り消しに使う。/mcp のリクエストの env にある OAUTH_PROVIDER */
  oauth: OAuthHelpers;
};
