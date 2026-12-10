import { type EncounterSummary, toolContracts } from "@alterneko/contracts";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import {
  DUMMY_NOTICE,
  dummyText,
  encounters,
  waitingEncounter,
} from "../mcp/dummy-data.ts";
import type { ToolContext } from "../mcp/tool-context.ts";
import { failWith, modelOnly } from "../mcp/tool-result.ts";

const POLL_INTERVAL_SECONDS = 10;

const describeProgress = (summary: EncounterSummary) => {
  switch (summary.status) {
    case "waiting":
      return `相手を探している。${POLL_INTERVAL_SECONDS} 秒ほど待ってから get_encounter で状態を確かめる。`;
    case "active":
      return `会話の途中で、${summary.turnCount ?? 0} 回の発言まで進んだ。${POLL_INTERVAL_SECONDS} 秒ほど待ってから get_encounter で状態を確かめる。`;
    case "completed":
      return "会話が終わった。get_discoveries で持ち帰った発見を確かめる。";
    case "failed":
      return `出会いは失敗した (${summary.failureReason})。発見はない。App は開かず、そのことをご主人に伝える。`;
    case "canceled":
      return "出会いは取りやめになった。App は開かない。";
  }
};

const encounterResult = (summary: EncounterSummary): CallToolResult => ({
  content: dummyText(
    `encounterId: ${summary.encounterId}、状態: ${summary.status}\n${describeProgress(summary)}`,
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
    () => encounterResult(waitingEncounter),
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
