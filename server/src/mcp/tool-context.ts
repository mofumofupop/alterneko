import type { Viewer } from "../identity/viewer.ts";

/**
 * ツールのハンドラーが使うもの。リクエストごとに作り、ドメインごとの register 関数に渡す。
 *
 * @example
 * registerAvatarTools(server, { env, viewer: resolveViewer(ctx.authInfo) });
 */
export type ToolContext = {
  env: Env;
  viewer: Viewer;
};
