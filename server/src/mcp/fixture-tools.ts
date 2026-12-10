import {
  type ContractError,
  type EncounterSummary,
  AvatarManifestSchema,
  createPresetIdSchema,
  DISCOVERIES_APP_URI,
  DiscoveryCollectionSchema,
  DiscoveryReportSchema,
  EncounterSummarySchema,
  MyAvatarSchema,
  toolContracts,
} from "@alterneko/contracts";
import discoveryCollectionJson from "@alterneko/contracts/fixtures/discovery-collection.json";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import manifestJson from "../../../assets/avatars/manifest.json";

// 実際の出会いと取り違えないよう、どの結果にもこの一文を付ける (AGENTS.md: 演出と事実のデータは分ける)。
const DUMMY_NOTICE =
  "これは開発用のダミーデータです。実際に起きた出会いや発見ではありません。";
const POLL_INTERVAL_SECONDS = 10;

const manifest = AvatarManifestSchema.parse(manifestJson);
const collection = DiscoveryCollectionSchema.parse(discoveryCollectionJson);

const myAvatar = MyAvatarSchema.parse({
  avatarId: "av_mike",
  displayName: "みけ",
  presetId: "blue-glasses",
  publicBio: "",
  revision: 0,
});
const me = { avatarId: myAvatar.avatarId, displayName: myAvatar.displayName };
const shiro = { avatarId: "av_shiro", displayName: "しろ" };
const yuki = { avatarId: "av_yuki", displayName: "ゆき" };

const waitingEncounter = EncounterSummarySchema.parse({
  encounterId: "enc_003",
  status: "waiting",
  participants: [me],
  startedAt: "2026-12-10T12:00:00Z",
});
const encounters = new Map(
  [
    {
      encounterId: "enc_001",
      status: "completed",
      participants: [me, shiro],
      turnCount: 6,
      startedAt: "2026-12-10T10:00:00Z",
      endedAt: "2026-12-10T10:04:00Z",
    },
    {
      encounterId: "enc_002",
      status: "completed",
      participants: [me, yuki],
      turnCount: 4,
      startedAt: "2026-12-10T11:00:00Z",
      endedAt: "2026-12-10T11:03:00Z",
    },
    waitingEncounter,
    {
      encounterId: "enc_004",
      status: "active",
      participants: [me, shiro],
      turnCount: 2,
      startedAt: "2026-12-10T12:10:00Z",
    },
    {
      encounterId: "enc_005",
      status: "failed",
      participants: [me, yuki],
      turnCount: 3,
      startedAt: "2026-12-10T12:20:00Z",
      endedAt: "2026-12-10T12:22:00Z",
      failureReason: "conversation_broken",
    },
  ].map((summary) => {
    const parsed = EncounterSummarySchema.parse(summary);
    return [parsed.encounterId, parsed] as const;
  }),
);

// discovery-collection.json の発見を、閲覧者 (みけ) が enc_001 と enc_002 で持ち帰ったことにする。
const report = DiscoveryReportSchema.parse({
  viewerAvatarId: myAvatar.avatarId,
  discoveries: collection.discoveries.map((item, index) => ({
    id: item.id,
    encounterId: index === 0 ? "enc_001" : "enc_002",
    forAvatarId: myAvatar.avatarId,
    ...item.content,
    sourceAvatarId: item.sourceAvatar.avatarId,
    evidenceEventIds: [`evt_00${index + 1}`],
    verification: "unverified",
    createdAt: "2026-12-10T10:04:00Z",
  })),
});
const collectionItems = new Map(
  collection.discoveries.map((item) => [item.id, item] as const),
);

const text = (body: string) => [
  { type: "text" as const, text: `${DUMMY_NOTICE}\n\n${body}` },
];

const failWith = (error: ContractError): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(error) }],
  isError: true,
});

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
  content: text(
    `encounterId: ${summary.encounterId}、状態: ${summary.status}\n${describeProgress(summary)}`,
  ),
  structuredContent: summary,
});

// App はどのツールも呼ばない (ADR-008)。
const modelOnly = { ui: { visibility: ["model"] } };

/**
 * fixture を返すだけのダミーのツールを登録する。
 * A が本物のホストで App とツールの流れを試すためのもので、保存も会話もしない。
 *
 * @example
 * const server = new McpServer({ name: "alterneko", version: "0.0.0" });
 * registerFixtureTools(server);
 */
export const registerFixtureTools = (server: McpServer) => {
  server.registerTool(
    "get_avatar_options",
    {
      description: `選べるアバターの外見の一覧を返す。label を読んで、ご主人の希望に合う id を update_avatar に渡す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_avatar_options.input,
      outputSchema: toolContracts.get_avatar_options.output,
      _meta: modelOnly,
    },
    () => {
      const options = {
        presets: manifest.presets.map(({ id, label }) => ({ id, label })),
      };
      return {
        content: text(
          options.presets
            .map((preset) => `${preset.id}: ${preset.label}`)
            .join("\n"),
        ),
        structuredContent: options,
      };
    },
  );

  server.registerTool(
    "get_my_avatar",
    {
      description: `自分のアバターを返す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_my_avatar.input,
      outputSchema: toolContracts.get_my_avatar.output,
      _meta: modelOnly,
    },
    () => ({
      content: text(
        `${myAvatar.displayName}、外見 ${myAvatar.presetId} (revision ${myAvatar.revision})`,
      ),
      structuredContent: myAvatar,
    }),
  );

  const presetIdSchema = createPresetIdSchema(manifest);
  server.registerTool(
    "update_avatar",
    {
      description: `自分のアバターの外見を変える。ダミーなので保存はしない。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.update_avatar.input,
      outputSchema: toolContracts.update_avatar.output,
      _meta: modelOnly,
    },
    ({ presetId, expectedRevision }) => {
      if (expectedRevision !== myAvatar.revision) {
        return failWith({
          code: "revision_conflict",
          message: `保存されている revision は ${myAvatar.revision}`,
        });
      }
      if (!presetIdSchema.safeParse(presetId).success) {
        return failWith({
          code: "invalid_input",
          message: `マニフェストにない presetId: ${presetId}`,
        });
      }
      const updated = {
        ...myAvatar,
        presetId,
        revision: myAvatar.revision + 1,
      };
      return {
        content: text(
          `外見を ${presetId} に変えた (revision ${updated.revision})`,
        ),
        structuredContent: updated,
      };
    },
  );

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
        content: text(
          filtered.discoveries.length === 0
            ? "持ち帰った発見はない。App は開かず、そのことをご主人に伝える。"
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
        discoveries: items.map(({ discoveryId, relevance }) => ({
          ...collectionItems.get(discoveryId),
          relevance: { summary: relevance },
        })),
      });
      return {
        content: text(
          `発見を ${shown.discoveries.length} 件、App で表示した。\n${shown.discoveries
            .map((discovery) => `- ${discovery.content.title}`)
            .join("\n")}`,
        ),
        structuredContent: shown,
      };
    },
  );
};
