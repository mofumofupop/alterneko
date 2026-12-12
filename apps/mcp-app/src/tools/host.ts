import {
  AppViewSchema,
  DiscoveryCollectionSchema,
  type AvatarPreview,
  type DiscoveryCollection,
} from "@alterneko/contracts";
import { App, type McpUiTheme } from "@modelcontextprotocol/ext-apps";
import { canContinueInChat, type ChatBridge } from "./continue-in-chat.ts";

export type CollectionResult =
  | { ok: true; collection: DiscoveryCollection }
  | { ok: false; reason: string };

export type PreviewResult =
  | { ok: true; preview: AvatarPreview }
  | { ok: false; reason: string };

/** App が開かれたツールの結果。show_discoveries なら発見の一覧、preview_avatar なら配色のプレビュー */
export type ToolResult =
  | ({ view: "discoveries" } & CollectionResult)
  | ({ view: "avatar-preview" } & PreviewResult);

/**
 * show_discoveries の structuredContent を、contracts のスキーマで確かめてから渡す。
 * App はツールを呼ばない (ADR-008)。ホストから届いた結果を読むだけ。
 */
export const parseCollection = (value: unknown): CollectionResult => {
  const parsed = DiscoveryCollectionSchema.safeParse(value);
  if (!parsed.success) {
    // 中身はホストの LLM や他人の発言に由来しうるので、画面には出さずコンソールにだけ残す
    console.warn(
      "DiscoveryCollection の検証に失敗しました",
      parsed.error.issues,
    );
    return { ok: false, reason: "発見のデータを読めませんでした" };
  }
  return { ok: true, collection: parsed.data };
};

/** kind が avatar-preview の値は、発見の一覧ではなく配色のプレビューとして読もうとしたものとみなす */
const isPreviewShaped = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  (value as { kind?: unknown }).kind === "avatar-preview";

/**
 * App を開いたツールの結果 (show_discoveries か preview_avatar) を、contracts の AppViewSchema で 1 回だけ確かめる (ADR-041)。
 * kind があれば配色のプレビュー、なければ発見の一覧として見せる。
 */
export const parseToolResult = (value: unknown): ToolResult => {
  const parsed = AppViewSchema.safeParse(value);
  if (parsed.success) {
    const view = parsed.data;
    return "kind" in view
      ? { view: "avatar-preview", ok: true, preview: view }
      : { view: "discoveries", ok: true, collection: view };
  }
  // 中身はホストの LLM や他人の発言に由来しうるので、画面には出さずコンソールにだけ残す
  console.warn("ツールの結果の検証に失敗しました", parsed.error.issues);
  return isPreviewShaped(value)
    ? {
        view: "avatar-preview",
        ok: false,
        reason: "猫の配色を読めませんでした",
      }
    : {
        view: "discoveries",
        ok: false,
        reason: "発見のデータを読めませんでした",
      };
};

/**
 * ホストと初期化 (ui/initialize と ui/notifications/initialized) をしてから、ツールの結果を待つ。
 * 初期化をしないと、ホストは App に何も送れず、ChatGPT ではタイムアウトする (#41)。
 * ホストのテーマは、初期化のあとと、ホストの状態が変わるたびに onTheme に渡す。ホストが渡さなければ undefined (ADR-038)。
 */
export const connectToHost = async (
  onResult: (result: ToolResult, chat: ChatBridge | null) => void,
  onTheme: (theme: McpUiTheme | undefined) => void,
) => {
  const app = new App({ name: "Alterneko", version: "0.1.0" });
  // 初期化より前に結果が届いても取りこぼさないよう、connect() の前に登録する
  app.ontoolresult = ({ structuredContent, isError }) => {
    if (isError) {
      // 失敗した結果には structuredContent がないので、どのツールかは分からない
      onResult(
        { view: "discoveries", ok: false, reason: "表示できませんでした" },
        null,
      );
      return;
    }
    // ツールの結果は初期化のあとに届くので、ここではホストの機能が分かっている
    onResult(
      parseToolResult(structuredContent),
      canContinueInChat(app) ? app : null,
    );
  };
  // 通知には変わった項目しか入らないので、ext-apps がまとめた getHostContext() から読む
  const notifyTheme = () => onTheme(app.getHostContext()?.theme);
  app.addEventListener("hostcontextchanged", notifyTheme);
  await app.connect();
  notifyTheme();
  return app;
};
