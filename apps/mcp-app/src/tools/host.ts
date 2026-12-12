import {
  DiscoveryCollectionSchema,
  type DiscoveryCollection,
} from "@alterneko/contracts";
import { App, type McpUiTheme } from "@modelcontextprotocol/ext-apps";
import { AvatarPreviewSchema, type AvatarPreview } from "../preview/schema.ts";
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

/**
 * preview_avatar の structuredContent を確かめてから渡す (#119)。
 * 色はサーバーが #RRGGBB だと確かめた値だが、App でも読める形かを確かめる。
 */
export const parsePreview = (value: unknown): PreviewResult => {
  const parsed = AvatarPreviewSchema.safeParse(value);
  if (!parsed.success) {
    console.warn("AvatarPreview の検証に失敗しました", parsed.error.issues);
    return { ok: false, reason: "猫の配色を読めませんでした" };
  }
  return { ok: true, preview: parsed.data };
};

/** kind が avatar-preview なら配色のプレビュー、それ以外は発見の一覧として読む */
const isPreviewShaped = (value: unknown) =>
  typeof value === "object" &&
  value !== null &&
  (value as { kind?: unknown }).kind === "avatar-preview";

/**
 * ツールの結果を、どの画面で見せるかと一緒に確かめる。
 * App はどのツールの結果かを、structuredContent の形 (kind) で見分ける。
 */
export const parseToolResult = (value: unknown): ToolResult =>
  isPreviewShaped(value)
    ? { view: "avatar-preview", ...parsePreview(value) }
    : { view: "discoveries", ...parseCollection(value) };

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
