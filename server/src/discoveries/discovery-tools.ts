import {
  DISCOVERIES_APP_URI,
  DiscoveryCollectionSchema,
  toolContracts,
} from "@alterneko/contracts";
import type { McpServer } from "@modelcontextprotocol/server";
import {
  collectionItems,
  DUMMY_NOTICE,
  dummyText,
  encounters,
  myAvatar,
  report,
} from "../mcp/dummy-data.ts";
import { NO_DISCOVERIES } from "../conversation/guidance.ts";
import type { ToolContext } from "../mcp/tool-context.ts";
import { failWith, modelOnly } from "../mcp/tool-result.ts";

/**
 * 発見のツール (get_discoveries、show_discoveries) を登録する。
 * いまはダミーのデータを返すだけ。#10 と #11 で D1 に保存した発見に置き換える。
 *
 * @example
 * registerDiscoveryTools(server, context);
 */
export const registerDiscoveryTools = (
  server: McpServer,
  _context: ToolContext,
) => {
  server.registerTool(
    "get_discoveries",
    {
      description: `出会いで持ち帰った発見を返す。encounterId を省くとすべての出会いから返す。発見があれば、それぞれがご主人にどう関係するかを書いて show_discoveries に渡す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_discoveries.input,
      outputSchema: toolContracts.get_discoveries.output,
      _meta: modelOnly,
    },
    ({ encounterId }) => {
      if (encounterId !== undefined && !encounters.has(encounterId)) {
        return failWith({
          code: "not_found",
          message: `ダミーにない encounterId: ${encounterId}`,
        });
      }
      const filtered = {
        ...report,
        discoveries: report.discoveries.filter(
          (discovery) =>
            encounterId === undefined || discovery.encounterId === encounterId,
        ),
      };
      return {
        content: dummyText(
          filtered.discoveries.length === 0
            ? NO_DISCOVERIES
            : filtered.discoveries
                .map(
                  (discovery) =>
                    `${discovery.id}: ${discovery.title}\n${discovery.summary}`,
                )
                .join("\n\n"),
        ),
        structuredContent: filtered,
      };
    },
  );

  server.registerTool(
    "show_discoveries",
    {
      description: `持ち帰った発見を MCP App で一覧にして見せる。relevance には、その発見がご主人にどう関係するかを 200 文字以内で書く。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.show_discoveries.input,
      outputSchema: toolContracts.show_discoveries.output,
      _meta: { ui: { ...modelOnly.ui, resourceUri: DISCOVERIES_APP_URI } },
    },
    ({ items }) => {
      const unknownIds = items
        .map((item) => item.discoveryId)
        .filter((id) => !collectionItems.has(id));
      if (unknownIds.length > 0) {
        return failWith({
          code: "not_found",
          message: `閲覧者に持ち帰った発見ではない discoveryId: ${unknownIds.join(", ")}`,
        });
      }
      const shown = DiscoveryCollectionSchema.parse({
        viewerAvatar: { appearancePresetId: myAvatar.presetId },
        discoveries: items.map(({ discoveryId, relevance }) => ({
          ...collectionItems.get(discoveryId),
          relevance: { summary: relevance },
        })),
      });
      return {
        content: dummyText(
          `発見を ${shown.discoveries.length} 件、App で表示した。\n${shown.discoveries
            .map((discovery) => `- ${discovery.content.title}`)
            .join("\n")}`,
        ),
        structuredContent: shown,
      };
    },
  );
};
