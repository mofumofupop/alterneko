import {
  AVATAR_ASSET_PATH_PREFIX,
  FONT_ASSET_PATH_PREFIX,
  FONT_STYLESHEET_PATH,
} from "@alterneko/contracts";

/** .vrm と .vrma はどちらも glTF のバイナリ (GLB) */
const GLTF_BINARY_MIME_TYPE = "model/gltf-binary";

/** ファイル名に版を付けて、中身を変えたら名前を変える (ADR-025) ので、1 年のあいだ取り直さなくてよい */
const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

/**
 * /fonts/line-seed-jp.css は版で変えないパスなので、使うたびに server に確かめさせる (ADR-032)。
 * 静的アセットには、いまの版のフォルダの woff2 しかない。期限付きで覚えさせると、版を上げたあとも
 * 古い CSS が消えた版の woff2 を指し、そのあいだは LINE Seed JP で出ない (PR #93 のレビュー)。
 * 中身が変わっていなければ ETag で 304 が返るので、確かめる通信は小さい。
 */
const STYLESHEET_CACHE_CONTROL = "no-cache";

const ALLOWED_METHODS = "GET, HEAD, OPTIONS";

/** App の iframe は server と別の origin なので、どの origin からでも取得できるようにする */
const CORS_HEADERS = { "Access-Control-Allow-Origin": "*" } as const;

/**
 * プリフライト (OPTIONS) の応答にだけ付けるヘッダー。
 * いまの GLTFLoader とフォントの読み込みは独自のヘッダーを付けないのでプリフライトは飛ばないが、
 * App が Range などのヘッダーを付けても断らないよう、求められたヘッダーを許す。
 */
const preflightHeaders = (request: Request) => {
  const requested = request.headers.get("Access-Control-Request-Headers");
  return {
    ...CORS_HEADERS,
    "Access-Control-Allow-Methods": ALLOWED_METHODS,
    ...(requested === null
      ? {}
      : { "Access-Control-Allow-Headers": requested }),
    "Access-Control-Max-Age": "86400",
    Vary: "Access-Control-Request-Headers",
  };
};

/** 配るアセットの種類ごとの、応答に付けるヘッダー */
export type PublicAssetKind = {
  /** 静的アセットが付ける Content-Type を上書きする。.vrm と .vrma は拡張子から決まらないので付ける */
  contentType?: string;
  /** 見つかったファイルに付ける Cache-Control */
  cacheControl: string;
};

/**
 * パスが、server が CORS を付けて配るアセットのどれに当たるか。当たらなければ null。
 * - /avatars/ の下: .vrm と .vrma (ADR-025)
 * - /fonts/ の下: LINE Seed JP の CSS と、版を付けたフォルダの woff2 と LICENSE (ADR-032)
 *
 * @example
 * publicAssetKind("/avatars/runtime/test-v1.vrm"); // => { contentType: "model/gltf-binary", cacheControl: "public, max-age=31536000, immutable" }
 * publicAssetKind("/mcp"); // => null
 */
export const publicAssetKind = (pathname: string): PublicAssetKind | null => {
  if (pathname.startsWith(AVATAR_ASSET_PATH_PREFIX)) {
    return {
      contentType: GLTF_BINARY_MIME_TYPE,
      cacheControl: IMMUTABLE_CACHE_CONTROL,
    };
  }
  if (pathname === FONT_STYLESHEET_PATH) {
    return { cacheControl: STYLESHEET_CACHE_CONTROL };
  }
  if (pathname.startsWith(FONT_ASSET_PATH_PREFIX)) {
    return { cacheControl: IMMUTABLE_CACHE_CONTROL };
  }
  return null;
};

/**
 * /avatars/ と /fonts/ の下のリクエストに、Worker の静的アセットから答える。
 * CORS のヘッダーを付け、見つかったファイルには種類ごとのキャッシュを付ける (ADR-025、ADR-032)。
 * フォントは別の origin から読むと CORS で取得するので、Allow-Origin がないと App で使えない。
 *
 * @example
 * const kind = publicAssetKind(url.pathname);
 * if (kind) return servePublicAsset(request, env.ASSETS, kind);
 */
export const servePublicAsset = async (
  request: Request,
  assets: Pick<Fetcher, "fetch">,
  kind: PublicAssetKind,
): Promise<Response> => {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: preflightHeaders(request),
    });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, {
      status: 405,
      headers: {
        ...CORS_HEADERS,
        Allow: ALLOWED_METHODS,
      },
    });
  }

  const asset = await assets.fetch(request);
  const headers = new Headers(asset.headers);
  for (const [name, value] of Object.entries(CORS_HEADERS)) {
    headers.set(name, value);
  }
  if (asset.status >= 200 && asset.status < 300) {
    headers.set("Cache-Control", kind.cacheControl);
    if (kind.contentType) headers.set("Content-Type", kind.contentType);
  } else if (asset.status === 304) {
    // 304 には本文がないので Content-Type は付けず、キャッシュの期限だけを延ばす。
    headers.set("Cache-Control", kind.cacheControl);
  } else {
    // まだ置いていないファイルの 404 や、変わりうるリダイレクトを覚えられると、置いたあとも取れなくなる。
    headers.set("Cache-Control", "no-store");
  }
  return new Response(asset.body, {
    status: asset.status,
    statusText: asset.statusText,
    headers,
  });
};
