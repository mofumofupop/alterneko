import { type EncounterSummary, toolContracts } from "@alterneko/contracts";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import {
  DUMMY_NOTICE,
  dummyText,
  encounters,
  waitingEncounter,
} from "../mcp/dummy-data.ts";
import { describeEncounter, ESSENTIALS } from "../conversation/guidance.ts";
import { POLL_INTERVAL_SECONDS } from "../conversation/limits.ts";
import type { ToolContext } from "../mcp/tool-context.ts";
import { failWith, modelOnly } from "../mcp/tool-result.ts";

const encounterResult = (
  summary: EncounterSummary,
  { withEssentials = false } = {},
): CallToolResult => ({
  content: dummyText(
    [
      `encounterId: ${summary.encounterId}、状態: ${summary.status}`,
      describeEncounter({ summary }),
      ...(withEssentials ? ["", ESSENTIALS] : []),
    ].join("\n"),
  ),
  structuredContent: summary,
});

/**
 * 出会いのツール (start_encounter、get_encounter) を登録する。
 * いまはダミーのデータを返すだけ。#7 でマッチングと D1 への保存に置き換える。
 *
 * @example
 * registerEncounterTools(server, context);
 */
export const registerEncounterTools = (
  server: McpServer,
  _context: ToolContext,
) => {
  server.registerTool(
    "start_encounter",
    {
      description: `ほかのユーザーの AI との出会いを始める。相手を待たずに waiting を返すので、そのあと get_encounter で終わったかを確かめる。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.start_encounter.input,
      outputSchema: toolContracts.start_encounter.output,
      _meta: modelOnly,
    },
    () => encounterResult(waitingEncounter, { withEssentials: true }),
  );

  server.registerTool(
    "get_encounter",
    {
      description: `出会いの状態と進み具合を返す。waiting か active のあいだは、${POLL_INTERVAL_SECONDS} 秒ほど待ってから呼び直す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_encounter.input,
      outputSchema: toolContracts.get_encounter.output,
      _meta: modelOnly,
    },
    ({ encounterId }) => {
      const summary = encounters.get(encounterId);
      return summary === undefined
        ? failWith({
            code: "not_found",
            message: `ダミーにない encounterId: ${encounterId}`,
          })
        : encounterResult(summary);
    },
  );
};
