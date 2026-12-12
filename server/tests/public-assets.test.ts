import {
  ASSET_ORIGIN_META_NAME,
  DISCOVERIES_APP_URI,
  FONT_STYLESHEET_PATH,
} from "@alterneko/contracts";
import { describe, expect, it } from "vitest";
import {
  publicAssetKind,
  servePublicAsset,
  type PublicAssetKind,
} from "../src/assets/public-assets.ts";
import {
  discoveriesAppContents,
  injectAssetOrigin,
} from "../src/discoveries/discoveries-app-resource.ts";

const ORIGIN = "https://alterneko.mfmf.moe";

/** 静的アセットの代わりに、決めた応答を返す */
const fakeAssets = (response: Response) => ({
  fetch: async () => response,
});

const AVATAR_PATH = "/avatars/runtime/test-v1.vrm";

const assetRequest = (method = "GET") =>
  new Request(`${ORIGIN}${AVATAR_PATH}`, { method });

const kindOf = (pathname: string): PublicAssetKind => {
  const kind = publicAssetKind(pathname);
  if (!kind) throw new Error(`${pathname} は配るアセットではない`);
  return kind;
};

/** /avatars/ の応答を作る */
const serveAvatarAsset = (
  request: Request,
  assets: Parameters<typeof servePublicAsset>[1],
) => servePublicAsset(request, assets, kindOf(AVATAR_PATH));

describe("App のリソース", () => {
  it("connectDomains と resourceDomains に、リクエストを受けた server の origin を入れる", () => {
    const [content] = discoveriesAppContents(
      "<html><head></head></html>",
      ORIGIN,
    );
    expect(content?.uri).toBe(DISCOVERIES_APP_URI);
    expect(content?._meta.ui.csp.connectDomains).toEqual([ORIGIN]);
    // フォントの CSS と woff2 は fetch ではないので、connectDomains では許されない (#90)
    expect(content?._meta.ui.csp.resourceDomains).toEqual([ORIGIN]);
  });

  it("App の HTML に、同じ origin を contracts の名前の meta で書き込む", () => {
    const [content] = discoveriesAppContents(
      "<html><head></head></html>",
      ORIGIN,
    );
    const meta = `<meta name="${ASSET_ORIGIN_META_NAME}" content="${ORIGIN}">`;
    expect(content?.text).toBe(`<html><head>${meta}</head></html>`);
  });

  it("head に属性があっても、head の直後に書き込む", () => {
    const html = injectAssetOrigin(
      '<html><head lang="ja"><title>x</title></head></html>',
      ORIGIN,
    );
    expect(html).toMatch(
      /^<html><head lang="ja"><meta name="[^"]+" content="[^"]+"><title>/,
    );
  });

  it("head がなければ DOCTYPE の直後に書き込む", () => {
    expect(injectAssetOrigin("<!DOCTYPE html><p>x</p>", ORIGIN)).toMatch(
      /^<!DOCTYPE html><meta [^>]+><p>x<\/p>$/,
    );
  });

  it("head も DOCTYPE もなければ先頭に書き込む", () => {
    expect(injectAssetOrigin("<p>x</p>", ORIGIN)).toMatch(
      /^<meta [^>]+><p>x<\/p>$/,
    );
  });

  it("origin の中の引用符を属性の外に出さない", () => {
    const html = injectAssetOrigin("<head></head>", 'http://x"><script>');
    expect(html).not.toContain("<script>");
    expect(html).toContain("&quot;&gt;&lt;script&gt;");
  });
});

describe("/avatars/ の配信", () => {
  it("/avatars/ の下だけを配信の対象にする", () => {
    expect(publicAssetKind("/avatars/runtime/test-v1.vrm")).not.toBeNull();
    expect(publicAssetKind("/avatars/motions/idle.vrma")).not.toBeNull();
    expect(publicAssetKind("/mcp")).toBeNull();
    expect(publicAssetKind("/avatarsx/a.vrm")).toBeNull();
  });

  it("見つかったファイルに CORS と長いキャッシュを付ける", async () => {
    const response = await serveAvatarAsset(
      assetRequest(),
      fakeAssets(new Response("glb", { status: 200 })),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Cache-Control")).toContain("immutable");
    expect(response.headers.get("Content-Type")).toBe("model/gltf-binary");
    expect(await response.text()).toBe("glb");
  });

  it("見つからないファイルの 404 はキャッシュさせない", async () => {
    const response = await serveAvatarAsset(
      assetRequest(),
      fakeAssets(new Response("not found", { status: 404 })),
    );
    expect(response.status).toBe(404);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("リダイレクトには長いキャッシュを付けない", async () => {
    const response = await serveAvatarAsset(
      assetRequest(),
      fakeAssets(
        new Response(null, {
          status: 307,
          headers: { Location: "/avatars/runtime/" },
        }),
      ),
    );
    expect(response.status).toBe(307);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).not.toBe("model/gltf-binary");
  });

  it("304 には長いキャッシュを付け、Content-Type は付けない", async () => {
    const response = await serveAvatarAsset(
      assetRequest(),
      fakeAssets(new Response(null, { status: 304 })),
    );
    expect(response.status).toBe(304);
    expect(response.headers.get("Cache-Control")).toContain("immutable");
    expect(response.headers.get("Content-Type")).toBeNull();
  });

  it("ふつうの応答には Allow-Origin だけを付け、プリフライト用のヘッダーは付けない", async () => {
    const response = await serveAvatarAsset(
      assetRequest(),
      fakeAssets(new Response("glb", { status: 200 })),
    );
    expect(response.headers.get("Access-Control-Allow-Methods")).toBeNull();
  });

  it("OPTIONS には静的アセットを読まずに、プリフライト用のヘッダーで答える", async () => {
    const request = new Request(`${ORIGIN}/avatars/runtime/test-v1.vrm`, {
      method: "OPTIONS",
      headers: { "Access-Control-Request-Headers": "range" },
    });
    const response = await serveAvatarAsset(request, {
      fetch: async () => {
        throw new Error("読まない");
      },
    });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Access-Control-Allow-Methods")).toContain(
      "GET",
    );
    expect(response.headers.get("Access-Control-Allow-Headers")).toBe("range");
  });

  it("GET と HEAD のほかは 405 で断る", async () => {
    const response = await serveAvatarAsset(
      assetRequest("POST"),
      fakeAssets(new Response("glb")),
    );
    expect(response.status).toBe(405);
  });
});

describe("/fonts/ の配信", () => {
  const WOFF2_PATH =
    "/fonts/line-seed-jp/5.3.3/line-seed-jp-0-400-normal.woff2";

  it("/fonts/ の下だけを配信の対象にする", () => {
    expect(publicAssetKind(WOFF2_PATH)).not.toBeNull();
    expect(publicAssetKind(FONT_STYLESHEET_PATH)).not.toBeNull();
    expect(publicAssetKind("/fontsx/a.woff2")).toBeNull();
  });

  it("版を付けたフォルダの woff2 には CORS と長いキャッシュを付け、Content-Type は静的アセットのものを使う", async () => {
    const response = await servePublicAsset(
      new Request(`${ORIGIN}${WOFF2_PATH}`),
      fakeAssets(
        new Response("woff2", { headers: { "Content-Type": "font/woff2" } }),
      ),
      kindOf(WOFF2_PATH),
    );
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    expect(response.headers.get("Cache-Control")).toContain("immutable");
    expect(response.headers.get("Content-Type")).toBe("font/woff2");
  });

  it("版で変えないパスの CSS は、使うたびに確かめさせる", async () => {
    const response = await servePublicAsset(
      new Request(`${ORIGIN}${FONT_STYLESHEET_PATH}`),
      fakeAssets(
        new Response("@font-face {}", {
          headers: { "Content-Type": "text/css" },
        }),
      ),
      kindOf(FONT_STYLESHEET_PATH),
    );
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe("*");
    // 期限付きで覚えさせると、版を上げたあとに消えた版の woff2 を指したままになる
    expect(response.headers.get("Cache-Control")).toBe("no-cache");
    expect(response.headers.get("Content-Type")).toBe("text/css");
  });
});
