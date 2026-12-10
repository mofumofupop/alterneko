import {
  OAuthProvider,
  type OAuthResourceContext,
} from "@cloudflare/workers-oauth-provider";
import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import { type AuthInfo, createMcpHandler } from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import {
  type AuthorizeEnv,
  type AuthProps,
  authorizeApp,
} from "./identity/authorize.ts";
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

const mcpHandler = createMcpHandler(
  (ctx) =>
    createAlternekoMcpServer({ env, viewer: resolveViewer(ctx.authInfo) }),
  {
    responseMode: "json",
  },
);

/** OAuthProvider が検証したトークンから、MCP の SDK に渡す authInfo を作る */
const toAuthInfo = (ctx: OAuthResourceContext<AuthProps>): AuthInfo => ({
  token: ctx.auth.token,
  clientId: ctx.auth.clientId ?? "",
  scopes: ctx.auth.scope,
  expiresAt: ctx.auth.expiresAt,
  extra: { ownerId: ctx.props.ownerId },
});

mcpApp.all(MCP_PATH, (c) =>
  mcpHandler.fetch(c.req.raw, {
    parsedBody: c.get("parsedBody"),
    authInfo: toAuthInfo(c.executionCtx as OAuthResourceContext<AuthProps>),
  }),
);

// OAuthProvider は resource (MCP のエンドポイントの URL) を作るときに決める必要がある。
// ローカル (http://localhost:5173) と本番で設定を分けずに済むよう、リクエストの origin ごとに作って使い回す。
// 本番では Cloudflare がホスト名でこの Worker に振り分けるので、届く origin は workers.dev などこの Worker のものに限られる。
// トークンは発行した origin でしか通らない。
// 型の引数に Env を使うと、cloudflare.config.ts がこのファイルの型から Env を作るので型が循環する。
const providers = new Map<string, OAuthProvider<AuthorizeEnv>>();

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

export default {
  fetch: async (
    request: Request,
    env: AuthorizeEnv,
    ctx: ExecutionContext,
  ): Promise<Response> => {
    const url = new URL(request.url);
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
