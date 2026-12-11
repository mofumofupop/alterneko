import {
  createPresetIdSchema,
  type MyAvatar,
  toolContracts,
} from "@alterneko/contracts";
import type { McpServer } from "@modelcontextprotocol/server";
import type { ToolContext } from "../mcp/tool-context.ts";
import { failWith, modelOnly } from "../mcp/tool-result.ts";
import { catchUnexpectedFailure } from "../mcp/unexpected-failure.ts";
import { manifest } from "./avatar-manifest.ts";
import { getOrCreateAvatar, updateAvatarPreset } from "./avatars.ts";

const presetIdSchema = createPresetIdSchema(manifest);

const describeAvatar = (avatar: MyAvatar) => {
  // 保存したあとでマニフェストから消えたプリセットには label がない。
  const label = manifest.presets.find(
    (preset) => preset.id === avatar.presetId,
  )?.label;
  const look =
    label === undefined ? avatar.presetId : `${avatar.presetId} (${label})`;
  return `${avatar.displayName}、外見 ${look}、revision ${avatar.revision}`;
};

/**
 * アバターのツール (get_avatar_options、get_my_avatar、update_avatar) を登録する。
 * アバターは D1 の avatars に読み書きし、まだない閲覧者にはデフォルトのプリセットで作る (#6)。
 *
 * @example
 * registerAvatarTools(server, context);
 */
export const registerAvatarTools = (
  server: McpServer,
  { env, viewer }: ToolContext,
) => {
  server.registerTool(
    "get_avatar_options",
    {
      description:
        "選べるアバターの外見の一覧を返す。label を読んで、ご主人の希望に合う id を update_avatar に渡す。",
      inputSchema: toolContracts.get_avatar_options.input,
      outputSchema: toolContracts.get_avatar_options.output,
      _meta: modelOnly,
    },
    catchUnexpectedFailure("get_avatar_options", () => {
      const presets = manifest.presets.map(({ id, label }) => ({ id, label }));
      return {
        content: [
          {
            type: "text",
            text: presets
              .map((preset) => `${preset.id}: ${preset.label}`)
              .join("\n"),
          },
        ],
        structuredContent: { presets },
      };
    }),
  );

  server.registerTool(
    "get_my_avatar",
    {
      description:
        "自分のアバターを返す。初めて呼んだときは、デフォルトの外見でアバターを作ってから返す。",
      inputSchema: toolContracts.get_my_avatar.input,
      outputSchema: toolContracts.get_my_avatar.output,
      _meta: modelOnly,
    },
    catchUnexpectedFailure("get_my_avatar", async () => {
      const avatar = await getOrCreateAvatar(env.DB, viewer.ownerId);
      return {
        content: [{ type: "text", text: describeAvatar(avatar) }],
        structuredContent: avatar,
      };
    }),
  );

  server.registerTool(
    "update_avatar",
    {
      description:
        "自分のアバターの外見を変える。presetId は get_avatar_options の id、expectedRevision は get_my_avatar で最後に読んだ revision を渡す。",
      inputSchema: toolContracts.update_avatar.input,
      outputSchema: toolContracts.update_avatar.output,
      _meta: modelOnly,
    },
    catchUnexpectedFailure(
      "update_avatar",
      async ({ presetId, expectedRevision }) => {
        if (!presetIdSchema.safeParse(presetId).success) {
          return failWith({
            code: "invalid_input",
            message: `マニフェストにない presetId: ${presetId}。get_avatar_options の id を使う`,
          });
        }
        const result = await updateAvatarPreset(
          env.DB,
          viewer.ownerId,
          presetId,
          expectedRevision,
        );
        if (!result.ok) {
          return failWith({
            code: result.reason,
            message: `保存されている revision は ${result.currentRevision}。get_my_avatar で読み直してから変える`,
          });
        }
        return {
          content: [
            {
              type: "text",
              text: `外見を変えた。${describeAvatar(result.avatar)}`,
            },
          ],
          structuredContent: result.avatar,
        };
      },
    ),
  );
};
