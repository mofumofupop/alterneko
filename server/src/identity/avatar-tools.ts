import {
  partLabels,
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

const describeAvatar = (avatar: MyAvatar, askName = true) => {
  // 保存したあとでマニフェストから消えたプリセットには label がない。
  const label = manifest.presets.find(
    (preset) => preset.id === avatar.presetId,
  )?.label;
  const look =
    label === undefined
      ? avatar.parts
        ? "自由配色"
        : avatar.presetId
      : `${avatar.presetId} (${label})`;
  const description = `${avatar.displayName}、外見 ${look}、revision ${avatar.revision}`;
  return askName && avatar.displayName === INITIAL_DISPLAY_NAME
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
  server.registerPrompt(
    "customize_avatar",
    {
      title: "猫を自由に配色する",
      description: "好きな色や雰囲気から、猫の5部位を配色する。",
    },
    () => ({
      messages: [
        {
          role: "user",
          content: {
            type: "text",
            text: "猫を自由に配色したい。get_avatar_options と get_my_avatar（appearanceOnly=true）で部位と現状を確認し、希望を聞いて。髪と耳としっぽは hair、瞳は iris、パーカーは hoodie、スカートは skirt、耳のライン・ポケットの印・ひも先は accent。プリセットは例で、自然言語から任意の #RRGGBB を選べる。相談中は保存せず、変更を頼まれたら指定分だけを update_avatar の parts に入れ、最新の revision を expectedRevision に渡す。出かける手順は始めない。",
          },
        },
      ],
    }),
  );

  server.registerTool(
    "get_avatar_options",
    {
      title: "猫の外見の候補を見る",
      description:
        "猫の5部位の自由配色（#RRGGBB）と作例を返す。自然言語から色を選べる。",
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
      const presets = manifest.presets.map(({ id, label, parts }) => ({
        id,
        label,
        parts,
      }));
      return textResult(
        toolContracts.get_avatar_options.output,
        { presets, parts: partLabels, format: "#RRGGBB" },
        'プリセットは作例。自然言語の希望を任意の #RRGGBB に変換する。例「髪だけ桜色」なら parts={"hair":"#FFB7C5"}。指定のない部位は送らない。相談だけなら保存しない。変更を頼まれたら get_my_avatar（appearanceOnly=true）で revision を確認して update_avatar を使う。外見の相談だけで出かけない。',
      );
    }),
  );

  server.registerTool(
    "get_my_avatar",
    {
      title: "自分の猫を見る",
      description:
        "自分のアバターを返す。初めて呼んだときは、デフォルトの外見でアバターを作ってから返す。外見だけなら appearanceOnly=true で現在の parts と revision を確認する。",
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
    catchUnexpectedFailure("get_my_avatar", async ({ appearanceOnly }) => {
      const avatar = await getOrCreateAvatar(env.DB, viewer.ownerId);
      if (appearanceOnly) {
        return textResult(
          toolContracts.get_my_avatar.output,
          avatar,
          "現在の配色は parts。希望の部位だけ update_avatar の parts に指定し、revision を expectedRevision に渡す。相談だけなら保存しない。",
        );
      }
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
        "自分のアバターの外見と表示名を変える。変えるものだけを渡す。get_avatar_options を参考に parts の hair、iris、hoodie、skirt、accent から変更する項目だけ任意の #RRGGBB で渡す。完成済みの組み合わせを選ぶ presetId と parts は併用しない。displayName はご主人に聞いた猫の名前 (ほかのユーザーにも見える)、expectedRevision は get_my_avatar で最後に読んだ revision を渡す。",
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
      async ({ parts, presetId, displayName, expectedRevision }) => {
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
          { parts, presetId, displayName },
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
          `アバターを変えた。${describeAvatar(result.avatar, false)}`,
        );
      },
    ),
  );
};
