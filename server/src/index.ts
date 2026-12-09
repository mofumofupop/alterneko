import { createMcpHonoApp } from "@modelcontextprotocol/hono";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createNyarcadeMcpServer } from "./mcp/server.ts";

// createMcpHonoApp returns an untyped Hono app but sets this variable in its JSON body middleware.
declare module "hono" {
  interface ContextVariableMap {
    parsedBody: unknown;
  }
}

// The default Host/Origin check only allows localhost and would reject the workers.dev host.
const app = createMcpHonoApp({ host: "public" });

const mcpHandler = createMcpHandler(createNyarcadeMcpServer, {
  responseMode: "json",
});

app.all("/mcp", (c) =>
  mcpHandler.fetch(c.req.raw, { parsedBody: c.get("parsedBody") }),
);

export default app;
