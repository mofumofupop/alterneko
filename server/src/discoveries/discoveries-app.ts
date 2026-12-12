import { DISCOVERIES_APP_URI } from "@alterneko/contracts";
import type { McpServer } from "@modelcontextprotocol/server";
// apps/mcp-app を先にビルドしておく必要がある。pnpm dev と pnpm build はビルドしてから server を動かす。
// A と B はお互いのコードを import しないので、ビルドした HTML だけを文字列として埋め込む。
import discoveriesAppHtml from "../../../apps/mcp-app/dist/index.html?raw";
import {
  discoveriesAppContents,
  MCP_APP_MIME_TYPE,
} from "./discoveries-app-resource.ts";

/**
 * show_discoveries と preview_avatar が開く App の HTML を、DISCOVERIES_APP_URI のリソースとして登録する (ADR-008、ADR-041)。
 * origin は、この MCP のリクエストを受けた server の origin。本番、プレビュー、pnpm dev で値を書き分けずに済む (ADR-025)。
 *
 * @example
 * registerDiscoveriesApp(server, "https://alterneko.mfmf.moe");
 */
export const registerDiscoveriesApp = (server: McpServer, origin: string) => {
  server.registerResource(
    "discoveries",
    DISCOVERIES_APP_URI,
    {
      title: "Alterneko の猫と発見",
      description:
        "猫が持ち帰った発見の一覧か、保存する前の猫の配色を見せる App",
      mimeType: MCP_APP_MIME_TYPE,
    },
    () => ({ contents: discoveriesAppContents(discoveriesAppHtml, origin) }),
  );
};
