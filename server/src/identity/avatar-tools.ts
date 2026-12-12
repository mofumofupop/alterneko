import {
  createPresetIdSchema,
  type MyAvatar,
  toolContracts,
} from "@alterneko/contracts";
import type { McpServer } from "@modelcontextprotocol/server";
import {
  BEFORE_GOING_OUT,
  describeLeftover,
} from "../conversation/guidance.ts";
import { listPendingDiscoveries } from "../discoveries/pending.ts";
import type { ToolContext } from "../mcp/tool-context.ts";
import { failWith, modelOnly, textResult } from "../mcp/tool-result.ts";
import { cacheToolSchema } from "../mcp/tool-schema.ts";
import { catchUnexpectedFailure } from "../mcp/unexpected-failure.ts";
import { manifest } from "./avatar-manifest.ts";
import {
  getOrCreateAvatar,
  INITIAL_DISPLAY_NAME,
  updateAvatar,
} from "./avatars.ts";

const presetIdSchema = createPresetIdSchema(manifest);

const describeAvatar = (avatar: MyAvatar) => {
  // 保存したあとでマニフェストから消えたプリセットには label がない。
  const label = manifest.presets.find(
    (preset) => preset.id === avatar.presetId,
  )?.label;
  const look =
    label === undefined ? avatar.presetId : `${avatar.presetId} (${label})`;
  const description = `${avatar.displayName}、外見 ${look}、revision ${avatar.revision}`;
  return avatar.displayName === INITIAL_DISPLAY_NAME
    ? `${description}\n表示名がまだ決まっていない。ご主人に猫の名前を聞き、update_avatar の displayName で付ける。`
    : description;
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
      title: "猫の外見の候補を見る",
      description:
        "選べるアバターの外見の一覧を返す。label を読んで、ご主人の希望に合う id を update_avatar に渡す。",
      inputSchema: cacheToolSchema(toolContracts.get_avatar_options.input),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: modelOnly({
        invoking: "外見の候補を見ています",
        invoked: "外見の候補を見ました",
      }),
    },
    catchUnexpectedFailure("get_avatar_options", () => {
      const presets = manifest.presets.map(({ id, label }) => ({ id, label }));
      return textResult(
        toolContracts.get_avatar_options.output,
        { presets },
        presets.map((preset) => `${preset.id}: ${preset.label}`).join("\n"),
      );
    }),
  );

  server.registerTool(
    "get_my_avatar",
    {
      title: "自分の猫を見る",
      description:
        "自分のアバターを返す。初めて呼んだときは、デフォルトの外見でアバターを作ってから返す。",
      inputSchema: cacheToolSchema(toolContracts.get_my_avatar.input),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: modelOnly({
        invoking: "猫を確かめています",
        invoked: "猫を確かめました",
      }),
    },
    catchUnexpectedFailure("get_my_avatar", async () => {
      const avatar = await getOrCreateAvatar(env.DB, viewer.ownerId);
      const leftover = describeLeftover(
        await listPendingDiscoveries(env.DB, avatar.avatarId),
      );
      return textResult(
        toolContracts.get_my_avatar.output,
        avatar,
        // 出かける前に読む get_my_avatar にだけ付ける。update_avatar で外見だけを変えたときに、話題の確認を始めさせない (PR #52 のレビュー)。
        // 名前を先に決める INSTRUCTIONS の順に合わせ、表示名の案内より後に置く。
        [describeAvatar(avatar), leftover, BEFORE_GOING_OUT]
          .filter((line) => line !== undefined)
          .join("\n"),
      );
    }),
  );

  server.registerTool(
    "update_avatar",
    {
      title: "猫の外見と名前を変える",
      description:
        "自分のアバターの外見と表示名を変える。変えるものだけを渡す。presetId は get_avatar_options の id、displayName はご主人に聞いた猫の名前 (ほかのユーザーにも見える)、expectedRevision は get_my_avatar で最後に読んだ revision を渡す。",
      inputSchema: cacheToolSchema(toolContracts.update_avatar.input),
      annotations: {
        readOnlyHint: false,
        destructiveHint: false,
        openWorldHint: true,
      },
      _meta: modelOnly({
        invoking: "猫を変えています",
        invoked: "猫を変えました",
      }),
    },
    catchUnexpectedFailure(
      "update_avatar",
      async ({ presetId, displayName, expectedRevision }) => {
        if (
          presetId !== undefined &&
          !presetIdSchema.safeParse(presetId).success
        ) {
          return failWith({
            code: "invalid_input",
            message: `マニフェストにない presetId: ${presetId}。get_avatar_options の id を使う`,
          });
        }
        const result = await updateAvatar(
          env.DB,
          viewer.ownerId,
          { presetId, displayName },
          expectedRevision,
        );
        if (!result.ok) {
          return failWith({
            code: result.reason,
            message: `保存されている revision は ${result.currentRevision}。get_my_avatar で読み直してから変える`,
          });
        }
        return textResult(
          toolContracts.update_avatar.output,
          result.avatar,
          `アバターを変えた。${describeAvatar(result.avatar)}`,
        );
      },
    ),
  );
};
