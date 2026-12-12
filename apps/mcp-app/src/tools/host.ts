import {
  DiscoveryCollectionSchema,
  type DiscoveryCollection,
} from "@alterneko/contracts";
import { App } from "@modelcontextprotocol/ext-apps";
import { canContinueInChat, type ChatBridge } from "./continue-in-chat.ts";

export type CollectionResult =
  | { ok: true; collection: DiscoveryCollection }
  | { ok: false; reason: string };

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
 * ホストと初期化 (ui/initialize と ui/notifications/initialized) をしてから、ツールの結果を待つ。
 * 初期化をしないと、ホストは App に何も送れず、ChatGPT ではタイムアウトする (#41)。
 */
export const connectToHost = async (
  onResult: (result: CollectionResult, chat: ChatBridge | null) => void,
) => {
  const app = new App({ name: "Alterneko", version: "0.1.0" });
  // 初期化より前に結果が届いても取りこぼさないよう、connect() の前に登録する
  app.ontoolresult = ({ structuredContent, isError }) => {
    if (isError) {
      onResult({ ok: false, reason: "発見を表示できませんでした" }, null);
      return;
    }
    // ツールの結果は初期化のあとに届くので、ここではホストの機能が分かっている
    onResult(
      parseCollection(structuredContent),
      canContinueInChat(app) ? app : null,
    );
  };
  await app.connect();
  return app;
};
