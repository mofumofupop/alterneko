import {
  DiscoveryCollectionSchema,
  type DiscoveryCollection,
} from "@alterneko/contracts";
import { App, type McpUiHostContext } from "@modelcontextprotocol/ext-apps";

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

export const connectToHost = async (
  onResult: (result: CollectionResult) => void,
  onContext: (app: App, context: McpUiHostContext) => void,
) => {
  const app = new App({ name: "Alterneko", version: "0.1.0" });
  app.ontoolresult = ({ structuredContent, isError }) => {
    if (isError) {
      onResult({ ok: false, reason: "発見を表示できませんでした" });
      return;
    }
    onResult(parseCollection(structuredContent));
  };
  app.onhostcontextchanged = (changed) =>
    onContext(app, { ...app.getHostContext(), ...changed });
  await app.connect();
  const context = app.getHostContext();
  if (context) onContext(app, context);
  return app;
};
