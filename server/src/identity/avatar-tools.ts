import {
  type AvatarParts,
  DISCOVERIES_APP_URI,
  type MyAvatar,
  partLabels,
  readPalette,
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
  previewPalette,
  updateAvatar,
} from "./avatars.ts";

const describeAvatar = (avatar: MyAvatar, askName = true) => {
  const description = `${avatar.displayName}、revision ${avatar.revision}`;
  return askName && avatar.displayName === INITIAL_DISPLAY_NAME
    ? `${description}\n表示名がまだ決まっていない。ご主人に猫の名前を聞き、update_avatar の displayName で付ける。`
    : description;
};

const SAVE_PREVIEW =
  "ご主人がこの配色でよいと言ったら、get_my_avatar（appearanceOnly=true）で revision を確認し、プレビューと同じ parts を update_avatar に渡して保存する。";

/** App を開かないホストのモデルにも配色が分かるように、5 部位の色を並べる。表示されたかは分からないので、表示したとは書かない (ADR-023) */
const describePreview = (parts: AvatarParts) =>
  [
    "提案中の配色を App に渡した。まだ保存していない。表示したとは言わず、次の配色を文章でご主人に伝え、これでよいかを聞く。",
    ...Object.entries(partLabels).map(
      ([part, label]) =>
        `- ${part}（${label}）: ${parts[part as keyof AvatarParts]}`,
    ),
    SAVE_PREVIEW,
  ].join("\n");

/**
 * アバターのツール (get_avatar_options、get_my_avatar、preview_avatar、update_avatar) を登録する。
 * アバターは D1 の avatars に読み書きし、まだない閲覧者には初期配色で作る (#6)。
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
            text: "猫を自由に配色したい。get_avatar_options と get_my_avatar（appearanceOnly=true）で部位と現状を確認し、希望を聞いて。髪と耳としっぽは hair、瞳は iris、パーカーは hoodie、スカートは skirt、耳のライン・ポケットの印・ひも先は accent。自然言語から任意の #RRGGBB を選べる。相談中は保存せず、色を提案したら preview_avatar の parts に相談中の色をすべて入れて見せる。ご主人がよいと言ったら、同じ parts を update_avatar に入れ、最新の revision を expectedRevision に渡す。出かける手順は始めない。",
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
        "猫の5部位の自由配色（#RRGGBB）と初期色を返す。自然言語から色を選べる。",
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
      return textResult(
        toolContracts.get_avatar_options.output,
        { defaults: manifest.defaults, parts: partLabels, format: "#RRGGBB" },
        '初期配色に戻すときは defaults の色を parts に使う。自然言語の希望を任意の #RRGGBB に変換する。例「髪だけ桜色」なら parts={"hair":"#FFB7C5"}。指定のない部位は送らない。色を提案したら、保存する前に preview_avatar で見せる。ご主人がよいと言ったら get_my_avatar（appearanceOnly=true）で revision を確認して update_avatar を使う。外見の相談だけで出かけない。',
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
          "現在の配色は parts。色を提案したら、保存する前に preview_avatar で見せる。ご主人がよいと言ったら、希望の部位だけ update_avatar の parts に指定し、revision を expectedRevision に渡す。",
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
    "preview_avatar",
    {
      title: "猫の配色を試しに見る",
      // Claude Code と ChatGPT は、structuredContent がある結果の content をモデルに渡さない。保存の案内はここにも書く (ADR-023)。
      description: `提案した配色の猫を、保存せずに、MCP App を開くホストでは 3D で見せる。parts を省くと今の猫を見せる。指定しない部位は保存されている色になり、前のプレビューの色は引き継がないので、相談中の色は毎回すべて parts に渡す。${SAVE_PREVIEW}`,
      inputSchema: cacheToolSchema(toolContracts.preview_avatar.input),
      outputSchema: cacheToolSchema(toolContracts.preview_avatar.output),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      },
      _meta: modelOnly({
        invoking: "配色を試しています",
        invoked: "配色を試しました",
        resourceUri: DISCOVERIES_APP_URI,
      }),
    },
    catchUnexpectedFailure("preview_avatar", async ({ parts }) => {
      const preview = toolContracts.preview_avatar.output.parse({
        kind: "avatar-preview",
        appearancePresetId: await previewPalette(env.DB, viewer.ownerId, parts),
      });
      return {
        content: [
          {
            type: "text",
            text: describePreview(readPalette(preview.appearancePresetId)!),
          },
        ],
        structuredContent: preview,
      };
    }),
  );

  server.registerTool(
    "update_avatar",
    {
      title: "猫の外見と名前を変える",
      description:
        "自分のアバターの外見と表示名を変える。変えるものだけを渡す。get_avatar_options を参考に parts の hair、iris、hoodie、skirt、accent から変更する項目だけ任意の #RRGGBB で渡す。displayName はご主人に聞いた猫の名前 (ほかのユーザーにも見える)、expectedRevision は get_my_avatar で最後に読んだ revision を渡す。",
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
      async ({ parts, displayName, expectedRevision }) => {
        const result = await updateAvatar(
          env.DB,
          viewer.ownerId,
          { parts, displayName },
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
