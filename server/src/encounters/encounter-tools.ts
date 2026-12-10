import { type EncounterSummary, toolContracts } from "@alterneko/contracts";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import {
  DUMMY_NOTICE,
  dummyText,
  encounters,
  waitingEncounter,
} from "../mcp/dummy-data.ts";
import {
  describeEncounter,
  ESSENTIALS,
  type EncounterGuidanceInput,
} from "../conversation/guidance.ts";
import { POLL_INTERVAL_SECONDS } from "../conversation/limits.ts";
import type { ToolContext } from "../mcp/tool-context.ts";
import { failWith, modelOnly } from "../mcp/tool-result.ts";

// ダミーには手番も発言もないので、active は相手の番、送っていない completed は相手の発言なしとして案内する。
// #7 と #8 で、保存した手番と発言から作るように置き換える。
const dummyGuidance = (summary: EncounterSummary): EncounterGuidanceInput => {
  switch (summary.status) {
    case "waiting":
    case "canceled":
      return { status: summary.status };
    case "active":
      return {
        status: "active",
        turnCount: summary.turnCount ?? 0,
        turn: { kind: "partner" },
      };
    case "completed":
      return summary.discoveriesSubmitted === true
        ? { status: "completed", discoveriesSubmitted: true }
        : {
            status: "completed",
            discoveriesSubmitted: false,
            partnerMessages: [],
          };
    case "failed":
      return {
        status: "failed",
        failureReason: summary.failureReason ?? "conversation_broken",
      };
  }
};

const encounterResult = (
  summary: EncounterSummary,
  { withEssentials = false } = {},
): CallToolResult => ({
  content: dummyText(
    [
      `encounterId: ${summary.encounterId}、状態: ${summary.status}`,
      // 最後の行は次に呼ぶツールにする (ADR-013)。守ることの要点は案内より前に置く。
      ...(withEssentials ? [ESSENTIALS, ""] : []),
      describeEncounter(dummyGuidance(summary)),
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
