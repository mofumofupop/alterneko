import type { McpUiTheme } from "@modelcontextprotocol/ext-apps";

/** 開発用の URL パラメーター `theme` を読む。light と dark のほかは、指定がないものとして扱う */
export const parseThemeParam = (value: string | null): McpUiTheme | undefined =>
  value === "light" || value === "dark" ? value : undefined;

/**
 * App のテーマを決める (ADR-038)。上から順に、最初に決まったものを使う。
 *
 * 1. 開発サーバーを直接開いたときの `?theme=` (`override`)
 * 2. ホストが渡す `hostContext.theme` (`host`)
 * 3. 端末の `prefers-color-scheme` (`prefersDark`)
 *
 * @example
 * resolveTheme({ override: undefined, host: "dark", prefersDark: false }); // => "dark"
 */
export const resolveTheme = (options: {
  override: McpUiTheme | undefined;
  host: McpUiTheme | undefined;
  prefersDark: boolean;
}): McpUiTheme =>
  options.override ?? options.host ?? (options.prefersDark ? "dark" : "light");
