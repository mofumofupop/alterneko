import {
  ASSET_ORIGIN_META_NAME,
  DISCOVERIES_APP_URI,
} from "@alterneko/contracts";

// App の HTML を埋め込む discoveries-app.ts と分けておく。CI はテストの前に App をビルドしないので、
// ビルドした HTML を import しないこのファイルだけをテストで読む。

/** MCP Apps のホストは、この MIME タイプのリソースを App として開く */
export const MCP_APP_MIME_TYPE = "text/html;profile=mcp-app";

const escapeHtmlAttribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

/**
 * App の HTML に、アセットを配る origin を `<meta>` で書き込む (ADR-025)。
 * `<head>` の直後に入れる。`<head>` がなければ `<!DOCTYPE>` の直後、それもなければ先頭に入れる。
 * `<!DOCTYPE>` より前に入れると、ブラウザが quirks mode で描く。
 *
 * @example
 * injectAssetOrigin("<html><head></head></html>", "https://alterneko.mfmf.moe");
 * // => '<html><head><meta name="alterneko-asset-origin" content="https://alterneko.mfmf.moe"></head></html>'
 */
export const injectAssetOrigin = (html: string, origin: string): string => {
  const meta = `<meta name="${ASSET_ORIGIN_META_NAME}" content="${escapeHtmlAttribute(origin)}">`;
  const anchor =
    /<head(\s[^>]*)?>/i.exec(html) ?? /^\s*<!doctype[^>]*>/i.exec(html);
  if (anchor === null) {
    return `${meta}${html}`;
  }
  const end = anchor.index + anchor[0].length;
  return `${html.slice(0, end)}${meta}${html.slice(end)}`;
};

/**
 * DISCOVERIES_APP_URI のリソースを読まれたときに返す contents を作る。
 * ホストは `_meta.ui.csp` で許した宛先にしか App から通信させないので、アセットを配る自分の origin を入れる。
 * VRM は fetch で読むので connectDomains に (#39)、フォントの CSS と woff2 は fetch ではないので resourceDomains に入れる (#90)。
 *
 * @example
 * discoveriesAppContents(html, "https://alterneko.mfmf.moe");
 */
export const discoveriesAppContents = (html: string, origin: string) => [
  {
    uri: DISCOVERIES_APP_URI,
    mimeType: MCP_APP_MIME_TYPE,
    text: injectAssetOrigin(html, origin),
    _meta: {
      ui: { csp: { connectDomains: [origin], resourceDomains: [origin] } },
    },
  },
];
