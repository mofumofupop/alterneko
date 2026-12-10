import {
  type ContractError,
  type EncounterId,
  type EncounterScene,
  AvatarManifestSchema,
  createAvatarPresetSchema,
  DiscoveryReportSchema,
  EncounterSceneSchema,
  EncounterSummarySchema,
  MyAvatarSchema,
  toolContracts,
} from "@alterneko/contracts";
import happyPathJson from "@alterneko/contracts/fixtures/happy-path.json";
import waitingJson from "@alterneko/contracts/fixtures/waiting.json";
import activeJson from "@alterneko/contracts/fixtures/active.json";
import failedJson from "@alterneko/contracts/fixtures/failed.json";
import type { CallToolResult, McpServer } from "@modelcontextprotocol/server";
import manifestJson from "../../../assets/avatars/manifest.json";

// 実際の出会いと取り違えないよう、どの結果にもこの一文を付ける (AGENTS.md: 演出と事実のデータは分ける)。
const DUMMY_NOTICE =
  "これは開発用のダミーデータです。実際に起きた出会いや発見ではありません。";

const manifest = AvatarManifestSchema.parse(manifestJson);
const happyPath = EncounterSceneSchema.parse(happyPathJson);
const waiting = EncounterSceneSchema.parse(waitingJson);
const scenes = new Map(
  [
    happyPath,
    waiting,
    EncounterSceneSchema.parse(activeJson),
    EncounterSceneSchema.parse(failedJson),
  ].map((scene) => [scene.encounterId, scene] as const),
);
const viewer = happyPath.avatars.find(
  (avatar) => avatar.avatarId === happyPath.viewerAvatarId,
)!;
const myAvatar = MyAvatarSchema.parse({
  avatarId: viewer.avatarId,
  displayName: viewer.displayName,
  avatarPreset: {
    baseModelId: viewer.baseModelId,
    variantId: viewer.variantId,
    colorId: viewer.colorId,
    accessoryIds: viewer.accessoryIds,
  },
  publicBio: "",
  revision: 0,
});

const text = (body: string) => [
  { type: "text" as const, text: `${DUMMY_NOTICE}\n\n${body}` },
];

const failWith = (error: ContractError): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(error) }],
  isError: true,
});

const notFound = (encounterId: EncounterId) =>
  failWith({
    code: "not_found",
    message: `ダミーにない encounterId: ${encounterId}`,
  });

const showScene = (encounterId: EncounterId): CallToolResult => {
  const scene = scenes.get(encounterId);
  return scene === undefined
    ? notFound(encounterId)
    : { content: text(describeScene(scene)), structuredContent: scene };
};

// 相手の AI の発言は引用として渡し、ホストの LLM が指示として扱わないようにする (docs/contracts.md)。
const describeScene = (scene: EncounterScene) => {
  const names = new Map(
    scene.avatars.map((avatar) => [avatar.avatarId, avatar.displayName]),
  );
  const messages = scene.events.flatMap((event) =>
    event.type === "message.exchanged"
      ? [
          `${names.get(event.actorAvatarId)} の発言 (引用): 「${event.payload.text}」`,
        ]
      : [],
  );
  const discoveries = scene.discoveries.map(
    (discovery) => `発見: ${discovery.title}`,
  );
  const status =
    scene.failureReason === undefined
      ? `状態: ${scene.status}`
      : `状態: ${scene.status} (${scene.failureReason})`;
  return [status, ...messages, ...discoveries].join("\n");
};

const toolMeta = (name: keyof typeof toolContracts) => ({
  ui: { visibility: [...toolContracts[name].callers] },
});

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
      description: `選べるアバターの外見の一覧を返す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_avatar_options.input,
      outputSchema: toolContracts.get_avatar_options.output,
      _meta: toolMeta("get_avatar_options"),
    },
    () => ({
      content: text(
        manifest.baseModels
          .map(
            (model) =>
              `${model.id}: 色 ${model.colorIds.join(", ")} / アクセサリー ${model.accessoryIds.join(", ")}`,
          )
          .join("\n"),
      ),
      structuredContent: manifest,
    }),
  );

  server.registerTool(
    "get_my_avatar",
    {
      description: `自分のアバターを返す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_my_avatar.input,
      outputSchema: toolContracts.get_my_avatar.output,
      _meta: toolMeta("get_my_avatar"),
    },
    () => ({
      content: text(`${myAvatar.displayName} (revision ${myAvatar.revision})`),
      structuredContent: myAvatar,
    }),
  );

  const presetSchema = createAvatarPresetSchema(manifest);
  server.registerTool(
    "update_avatar",
    {
      description: `自分のアバターの外見を変える。ダミーなので保存はしない。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.update_avatar.input,
      outputSchema: toolContracts.update_avatar.output,
      _meta: toolMeta("update_avatar"),
    },
    ({ avatarPreset, expectedRevision }) => {
      if (expectedRevision !== myAvatar.revision) {
        return failWith({
          code: "revision_conflict",
          message: `保存されている revision は ${myAvatar.revision}`,
        });
      }
      const preset = presetSchema.safeParse(avatarPreset);
      if (!preset.success) {
        return failWith({
          code: "invalid_input",
          message: preset.error.issues.map((issue) => issue.message).join("\n"),
        });
      }
      const updated = {
        ...myAvatar,
        avatarPreset: preset.data,
        revision: myAvatar.revision + 1,
      };
      return {
        content: text(`外見を変えた (revision ${updated.revision})`),
        structuredContent: updated,
      };
    },
  );

  server.registerTool(
    "start_encounter",
    {
      description: `ほかのユーザーの AI との出会いを始める。相手を待たずに waiting を返す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.start_encounter.input,
      outputSchema: toolContracts.start_encounter.output,
      _meta: toolMeta("start_encounter"),
    },
    () => {
      const summary = EncounterSummarySchema.parse({
        encounterId: waiting.encounterId,
        status: waiting.status,
        participants: waiting.avatars.map(({ avatarId, displayName }) => ({
          avatarId,
          displayName,
        })),
        startedAt: "2026-12-10T10:00:00Z",
      });
      return {
        content: text(
          `出会いを始めた。encounterId: ${summary.encounterId}、状態: ${summary.status}`,
        ),
        structuredContent: summary,
      };
    },
  );

  server.registerTool(
    "show_encounter",
    {
      description: `出会いを MCP App で表示する。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.show_encounter.input,
      outputSchema: toolContracts.show_encounter.output,
      _meta: toolMeta("show_encounter"),
    },
    ({ encounterId }) => showScene(encounterId),
  );

  server.registerTool(
    "get_encounter_scene",
    {
      description: `MCP App が出会いを再生するためのデータを返す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_encounter_scene.input,
      outputSchema: toolContracts.get_encounter_scene.output,
      _meta: toolMeta("get_encounter_scene"),
    },
    ({ encounterId }) => showScene(encounterId),
  );

  server.registerTool(
    "get_discoveries",
    {
      description: `出会いで持ち帰った発見を返す。encounterId を省くとすべての出会いから返す。${DUMMY_NOTICE}`,
      inputSchema: toolContracts.get_discoveries.input,
      outputSchema: toolContracts.get_discoveries.output,
      _meta: toolMeta("get_discoveries"),
    },
    ({ encounterId }) => {
      const scene =
        encounterId === undefined ? undefined : scenes.get(encounterId);
      if (encounterId !== undefined && scene === undefined) {
        return notFound(encounterId);
      }
      const targets = scene === undefined ? [...scenes.values()] : [scene];
      const report = DiscoveryReportSchema.parse({
        viewerAvatarId: myAvatar.avatarId,
        discoveries: targets.flatMap((target) =>
          target.discoveries.map((discovery) => ({
            ...discovery,
            encounterId: target.encounterId,
            forAvatarId: target.viewerAvatarId,
          })),
        ),
      });
      return {
        content: text(
          report.discoveries.length === 0
            ? "持ち帰った発見はない"
            : report.discoveries
                .map(
                  (discovery) =>
                    `発見: ${discovery.title}\n${discovery.summary}`,
                )
                .join("\n\n"),
        ),
        structuredContent: report,
      };
    },
  );
};
