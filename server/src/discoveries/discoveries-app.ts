import { DISCOVERIES_APP_URI } from "@alterneko/contracts";
import type { McpServer } from "@modelcontextprotocol/server";
// apps/mcp-app を先にビルドしておく必要がある。pnpm dev と pnpm build はビルドしてから server を動かす。
// A と B はお互いのコードを import しないので、ビルドした HTML だけを文字列として埋め込む。
import discoveriesAppHtml from "../../../apps/mcp-app/dist/index.html?raw";

/** MCP Apps のホストは、この MIME タイプのリソースを App として開く */
const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";

/**
 * show_discoveries が開く App の HTML を、DISCOVERIES_APP_URI のリソースとして登録する (ADR-008)。
 *
 * @example
 * registerDiscoveriesApp(server);
 */
export const registerDiscoveriesApp = (server: McpServer) => {
  server.registerResource(
    "discoveries",
    DISCOVERIES_APP_URI,
    {
      title: "持ち帰った発見",
      description: "猫が出会いから持ち帰った発見の一覧を見せる App",
      mimeType: MCP_APP_MIME_TYPE,
    },
    () => ({
      contents: [
        {
          uri: DISCOVERIES_APP_URI,
          mimeType: MCP_APP_MIME_TYPE,
          text: discoveriesAppHtml,
        },
      ],
    }),
  );
};
