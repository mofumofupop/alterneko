import { McpServer } from "@modelcontextprotocol/server";
import { registerDiscoveryTools } from "../discoveries/discovery-tools.ts";
import { registerEncounterTools } from "../encounters/encounter-tools.ts";
import { registerAvatarTools } from "../identity/avatar-tools.ts";
import type { ToolContext } from "./tool-context.ts";

/**
 * リクエストを受けた本人のための MCP サーバーを作る。createMcpHandler がリクエストごとに呼ぶ。
 *
 * @example
 * createMcpHandler((ctx) =>
 *   createAlternekoMcpServer({ env, viewer: resolveViewer(ctx.authInfo) }),
 * );
 */
export const createAlternekoMcpServer = (context: ToolContext) => {
  const server = new McpServer({ name: "alterneko", version: "0.0.0" });
  registerAvatarTools(server, context);
  registerEncounterTools(server, context);
  registerDiscoveryTools(server, context);
  return server;
};
