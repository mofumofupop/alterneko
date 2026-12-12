import {
  type OAuthHelpers,
  OAuthProvider,
  type OAuthResourceContext,
} from "@cloudflare/workers-oauth-provider";
import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import { type AuthInfo, createMcpHandler } from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import { publicAssetKind, servePublicAsset } from "./assets/public-assets.ts";
import {
  type AuthorizeEnv,
  type AuthProps,
  authorizeApp,
} from "./identity/authorize.ts";
import { grantExists, grantIdOfToken } from "./identity/grants.ts";
import { resolveViewer } from "./identity/viewer.ts";
import { createAlternekoMcpServer } from "./mcp/server.ts";

// createMcpHonoApp が返す Hono アプリは型が付いていないが、JSON ボディのミドルウェアがこの変数をセットする。
declare module "hono" {
  interface ContextVariableMap {
    parsedBody: unknown;
  }
}

const MCP_PATH = "/mcp";

// 既定の Host と Origin の検証は localhost しか許可しないので、workers.dev のホストが拒否される。
const mcpApp = createMcpHonoApp({ host: "public" });

/** toAuthInfo が authInfo.extra に入れた OAuthHelpers を取り出す */
const oauthHelpersOf = (authInfo: AuthInfo | undefined) => {
  const oauth = authInfo?.extra?.oauth;
  if (oauth === undefined) {
    throw new Error("authInfo に OAuthHelpers がない");
  }
  return oauth as OAuthHelpers;
};

/** createMcpHandler が渡す元のリクエストから、リクエストを受けた server の origin を取り出す */
const requestOriginOf = (request: Request | undefined) => {
  if (request === undefined) {
    throw new Error("MCP のリクエストがない");
  }
  return new URL(request.url).origin;
};

const mcpHandler = createMcpHandler(
  (ctx) =>
    createAlternekoMcpServer(
      {
        env,
        viewer: resolveViewer(ctx.authInfo),
        oauth: oauthHelpersOf(ctx.authInfo),
      },
      requestOriginOf(ctx.requestInfo),
    ),
  {
    responseMode: "json",
  },
);

/**
 * OAuthProvider が検証したトークンから、MCP の SDK に渡す authInfo を作る。
 * createMcpHandler はサーバーを作る関数に authInfo しか渡さないので、接続のツールが使う OAuthHelpers も extra に入れる。
 */
const toAuthInfo = (
  ctx: OAuthResourceContext<AuthProps>,
  oauth: OAuthHelpers,
): AuthInfo => ({
  token: ctx.auth.token,
  clientId: ctx.auth.clientId ?? "",
  scopes: ctx.auth.scope,
  expiresAt: ctx.auth.expiresAt,
  extra: {
    ownerId: ctx.props.ownerId,
    grantId: grantIdOfToken(ctx.auth.token),
    oauth,
  },
});

mcpApp.all(MCP_PATH, async (c) => {
  const resource = c.executionCtx as OAuthResourceContext<AuthProps>;
  if (!(await grantExists(env.OAUTH_KV, resource.auth.token))) {
    // ライブラリがトークンを拒むときと同じ形で返し、クライアントにつなぎ直させる。
    return new Response(null, {
      status: 401,
      headers: {
        "WWW-Authenticate": `Bearer realm="OAuth", resource_metadata="${new URL(c.req.url).origin}/.well-known/oauth-protected-resource${MCP_PATH}", error="invalid_token"`,
      },
    });
  }
  return mcpHandler.fetch(c.req.raw, {
    parsedBody: c.get("parsedBody"),
    // OAuthProvider は /mcp の env にも OAUTH_PROVIDER を足してから渡す。
    authInfo: toAuthInfo(resource, (c.env as AuthorizeEnv).OAUTH_PROVIDER),
  });
});

// OAuthProvider は resource (MCP のエンドポイントの URL) を作るときに決める必要がある。
// ローカル (http://localhost:5173) と本番で設定を分けずに済むよう、リクエストの origin ごとに作って使い回す。
// 本番では Cloudflare がホスト名でこの Worker に振り分けるので、届く origin は workers.dev などこの Worker のものに限られる。
// トークンは発行した origin でしか通らない。
// 型の引数に Env を使うと、cloudflare.config.ts がこのファイルの型から Env を作るので型が循環する。
const providers = new Map<string, OAuthProvider<AuthorizeEnv>>();

// 既定の 1 時間だと、つないだクライアントが毎時リフレッシュし、そのたびに KV に 2 回書く。
// KV の書き込みは無料プランで 1 日 1,000 回までなので、24 時間に伸ばす (#76)。
// revokeGrant は KV の list の遅れでアクセストークンを消し漏らすことがあるので、/mcp ではグラントが残っているかも確かめる。
const ACCESS_TOKEN_TTL_SECONDS = 24 * 60 * 60;

const providerFor = (origin: string): OAuthProvider<AuthorizeEnv> => {
  let provider = providers.get(origin);
  if (provider === undefined) {
    provider = new OAuthProvider<AuthorizeEnv>({
      apiRoute: MCP_PATH,
      apiHandler: mcpApp,
      defaultHandler: authorizeApp,
      authorizeEndpoint: "/authorize",
      tokenEndpoint: "/oauth/token",
      // MCP Inspector など、Client ID Metadata Document に対応していないクライアントのため。
      clientRegistrationEndpoint: "/oauth/register",
      clientIdMetadataDocumentEnabled: true,
      accessTokenTTL: ACCESS_TOKEN_TTL_SECONDS,
      resourceMetadata: {
        resource: `${origin}${MCP_PATH}`,
        authorization_servers: [origin],
        resource_name: "Alterneko",
      },
    });
    providers.set(origin, provider);
  }
  return provider;
};

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Worker が受け取る env。ASSETS は /avatars/ の .vrm と .vrma と、/fonts/ のフォントを配る静的アセット (ADR-025、ADR-036) */
type WorkerEnv = AuthorizeEnv & { ASSETS: Fetcher };

export default {
  fetch: async (
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> => {
    const url = new URL(request.url);
    // cloudflare.config.ts の runWorkerFirst で、/avatars/ と /fonts/ の下だけは静的アセットより先にここへ届く。
    // ログインは要らない。リポジトリで公開している自前のアセットだけを配る。
    const assetKind = publicAssetKind(url.pathname);
    if (assetKind) {
      return servePublicAsset(request, env.ASSETS, assetKind);
    }
    // OAuth は https か、ループバックの http でしか使えない。ほかの http は OAuthProvider を作るときに例外になる。
    if (url.protocol !== "https:" && !LOOPBACK_HOSTS.has(url.hostname)) {
      return new Response("https か localhost で開いてください。", {
        status: 400,
      });
    }
    // OAuthProvider は env.OAUTH_PROVIDER がまだなければ足す。env は同じ isolate のリクエストで共有されるので、
    // そのまま渡すと最初の origin の OAUTH_PROVIDER がほかの origin でも使われる。リクエストごとに写して渡す。
    return providerFor(url.origin).fetch(request, { ...env }, ctx);
  },
};
