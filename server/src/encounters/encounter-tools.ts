import {
  type AvatarId,
  type EncounterSummary,
  toolContracts,
} from "@alterneko/contracts";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import {
  describeEncounter,
  ESSENTIALS,
  type EncounterGuidanceInput,
} from "../conversation/guidance.ts";
import { POLL_INTERVAL_SECONDS } from "../conversation/limits.ts";
import { getOrCreateAvatar } from "../identity/avatars.ts";
import type { ToolContext } from "../mcp/tool-context.ts";
import { failWith, modelOnly } from "../mcp/tool-result.ts";
import {
  getEncounter,
  startEncounter,
  WAITING_TIMEOUT_SECONDS,
} from "./encounters.ts";

// 発言はまだ送れない (#8) ので、active は発言が 0 通のときだけを案内できる。
// participants は seat の順なので、閲覧者が先頭なら先に待っていた側で、先に話す (ADR-009)。
// 発言の手番と操作、completed の相手の発言は、#8 で保存した発言から作るように置き換える。
const toGuidance = (
  summary: EncounterSummary,
  viewerAvatarId: AvatarId,
): EncounterGuidanceInput => {
  switch (summary.status) {
    case "waiting":
    case "canceled":
      return { status: summary.status };
    case "active":
      return {
        status: "active",
        turnCount: summary.turnCount ?? 0,
        turn:
          summary.turnCount === 0 &&
          summary.participants[0]?.avatarId === viewerAvatarId
            ? { kind: "first" }
            : { kind: "partner" },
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
      // EncounterSummarySchema が failed には failureReason を必ず入れさせるので、ないなら契約が壊れている。
      if (summary.failureReason === undefined) {
        throw new Error(
          `failed の出会い ${summary.encounterId} に failureReason がない`,
        );
      }
      return { status: "failed", failureReason: summary.failureReason };
  }
};

const encounterResult = (
  summary: EncounterSummary,
  viewerAvatarId: AvatarId,
  { withEssentials = false } = {},
): CallToolResult => ({
  content: [
    {
      type: "text",
      text: [
        `encounterId: ${summary.encounterId}、状態: ${summary.status}`,
        // 最後の行は次に呼ぶツールにする (ADR-013)。守ることの要点は案内より前に置く。
        ...(withEssentials ? [ESSENTIALS, ""] : []),
        describeEncounter(toGuidance(summary, viewerAvatarId)),
      ].join("\n"),
    },
  ],
  structuredContent: summary,
});

/**
 * 出会いのツール (start_encounter、get_encounter) を登録する。
 * 出会いは D1 の encounters と encounter_participants に読み書きし、待っている人がいればそこで組む (#7)。
 *
 * @example
 * registerEncounterTools(server, context);
 */
export const registerEncounterTools = (
  server: McpServer,
  { env, viewer }: ToolContext,
) => {
  server.registerTool(
    "start_encounter",
    {
      description: `ほかのユーザーの猫との出会いを始める。待っている猫がいればすぐ組んで active を返し、いなければ waiting を返す。どちらも相手を待たずに返るので、そのあと get_encounter で状態を確かめる。${WAITING_TIMEOUT_SECONDS} 秒たっても相手が見つからなければ failed (no_partner) になる。進んでいる出会いがあるあいだは、新しく作らずにそれを返す。`,
      inputSchema: toolContracts.start_encounter.input,
      outputSchema: toolContracts.start_encounter.output,
      _meta: modelOnly,
    },
    async () => {
      const avatar = await getOrCreateAvatar(env.DB, viewer.ownerId);
      const summary = await startEncounter(env.DB, avatar.avatarId);
      return encounterResult(summary, avatar.avatarId, {
        withEssentials: true,
      });
    },
  );

  server.registerTool(
    "get_encounter",
    {
      description: `出会いの状態と進み具合を返す。waiting か active のあいだは、${POLL_INTERVAL_SECONDS} 秒ほど待ってから呼び直す。`,
      inputSchema: toolContracts.get_encounter.input,
      outputSchema: toolContracts.get_encounter.output,
      _meta: modelOnly,
    },
    async ({ encounterId }) => {
      const avatar = await getOrCreateAvatar(env.DB, viewer.ownerId);
      const summary = await getEncounter(env.DB, avatar.avatarId, encounterId);
      return summary === null
        ? failWith({
            code: "not_found",
            message: `encounterId ${encounterId} の出会いは見つからない。start_encounter が返した encounterId を使う`,
          })
        : encounterResult(summary, avatar.avatarId);
    },
  );
};
