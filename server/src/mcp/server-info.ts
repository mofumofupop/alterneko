/** server の静的アセットとして配るアイコンのパス。vite.config.ts が assets/brand/ から写す */
export const ICON_PATH = "/icon.png";

const ICON_SIZE = "800x800";

/**
 * MCP の initialize で返すサーバーの情報。クライアントは title を表示名に、icons をアイコンに使う。
 * claude.ai のカスタムコネクタのように icons を表示しないクライアントもある。
 *
 * @example
 * new McpServer(alternekoServerInfo("https://alterneko.mfmf.moe"), { instructions });
 */
export const alternekoServerInfo = (origin: string) => ({
  name: "alterneko",
  title: "Alterneko",
  version: "0.0.0",
  icons: [
    {
      src: `${origin}${ICON_PATH}`,
      mimeType: "image/png",
      sizes: [ICON_SIZE],
    },
  ],
});
