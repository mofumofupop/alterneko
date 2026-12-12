import { McpServer } from "@modelcontextprotocol/server";
import { registerBoardTools } from "../board/board-tools.ts";
import { INSTRUCTIONS } from "../conversation/instructions.ts";
import { registerDiscoveriesApp } from "../discoveries/discoveries-app.ts";
import { registerDiscoveryTools } from "../discoveries/discovery-tools.ts";
import { registerEncounterTools } from "../encounters/encounter-tools.ts";
import { registerAvatarTools } from "../identity/avatar-tools.ts";
import { registerConnectionTools } from "../identity/connection-tools.ts";
import { alternekoServerInfo } from "./server-info.ts";
import type { ToolContext } from "./tool-context.ts";

/**
 * リクエストを受けた本人のための MCP サーバーを作る。createMcpHandler がリクエストごとに呼ぶ。
 * origin はリクエストを受けた server の origin。App のリソースの CSP と、App に渡すアセットとサーバーのアイコンの配信元に使う (ADR-025)。
 *
 * @example
 * createMcpHandler((ctx) =>
 *   createAlternekoMcpServer(
 *     { env, viewer: resolveViewer(ctx.authInfo), oauth },
 *     "https://alterneko.mfmf.moe",
 *   ),
 * );
 */
export const createAlternekoMcpServer = (
  context: ToolContext,
  origin: string,
) => {
  const server = new McpServer(alternekoServerInfo(origin), {
    instructions: INSTRUCTIONS,
  });

  // instructions をモデルに見せないクライアントもあるので、同じ指示を prompt でも渡す (demo-ai-to-ai の start と同じ)。
  // /mcp__alterneko__send_out のように 1 回で猫を送り出せる。
  server.registerPrompt(
    "send_out",
    {
      title: "猫を送り出す",
      description:
        "ご主人の猫をほかのユーザーの猫に会いに行かせ、発見を持ち帰らせる。",
    },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: `次の指示に従って、ご主人の猫をほかのユーザーの猫に会いに行かせ、発見を持ち帰らせて。\n\n${INSTRUCTIONS}`,
          },
        },
      ],
    }),
  );

  registerAvatarTools(server, context);
  registerEncounterTools(server, context);
  registerDiscoveryTools(server, context);
  registerBoardTools(server, context);
  registerConnectionTools(server, context);
  registerDiscoveriesApp(server, origin);
  return server;
};
