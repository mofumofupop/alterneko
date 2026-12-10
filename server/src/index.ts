import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { env } from "cloudflare:workers";
import { resolveViewer } from "./identity/viewer.ts";
import { createAlternekoMcpServer } from "./mcp/server.ts";

// createMcpHonoApp が返す Hono アプリは型が付いていないが、JSON ボディのミドルウェアがこの変数をセットする。
declare module "hono" {
  interface ContextVariableMap {
    parsedBody: unknown;
  }
}

// 既定の Host と Origin の検証は localhost しか許可しないので、workers.dev のホストが拒否される。
const app = createMcpHonoApp({ host: "public" });

const mcpHandler = createMcpHandler(
  (ctx) =>
    createAlternekoMcpServer({ env, viewer: resolveViewer(ctx.authInfo) }),
  {
    responseMode: "json",
  },
);

app.all("/mcp", (c) =>
  mcpHandler.fetch(c.req.raw, { parsedBody: c.get("parsedBody") }),
);

export default app;
