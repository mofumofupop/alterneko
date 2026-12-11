import { AVATAR_ASSET_PATH_PREFIX } from "@alterneko/contracts";

/** .vrm と .vrma はどちらも glTF のバイナリ (GLB) */
const GLTF_BINARY_MIME_TYPE = "model/gltf-binary";

/** ファイル名に版を付けて、中身を変えたら名前を変える (ADR-025) ので、1 年のあいだ取り直さなくてよい */
const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

const ALLOWED_METHODS = "GET, HEAD, OPTIONS";

/** App の iframe は server と別の origin なので、どの origin からでも取得できるようにする */
const CORS_HEADERS = { "Access-Control-Allow-Origin": "*" } as const;

/**
 * プリフライト (OPTIONS) の応答にだけ付けるヘッダー。
 * いまの GLTFLoader は独自のヘッダーを付けないのでプリフライトは飛ばないが、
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

/**
 * パスが、server が .vrm と .vrma を配る /avatars/ の下かどうか。
 *
 * @example
 * isAvatarAssetPath("/avatars/runtime/test-v1.vrm"); // => true
 * isAvatarAssetPath("/mcp"); // => false
 */
export const isAvatarAssetPath = (pathname: string) =>
  pathname.startsWith(AVATAR_ASSET_PATH_PREFIX);

/**
 * /avatars/ の下のリクエストに、Worker の静的アセットから答える。
 * CORS のヘッダーを付け、見つかったファイルには長いキャッシュを付ける (ADR-025)。
 *
 * @example
 * if (isAvatarAssetPath(url.pathname)) return serveAvatarAsset(request, env.ASSETS);
 */
export const serveAvatarAsset = async (
  request: Request,
  assets: Pick<Fetcher, "fetch">,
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
    headers.set("Cache-Control", IMMUTABLE_CACHE_CONTROL);
    headers.set("Content-Type", GLTF_BINARY_MIME_TYPE);
  } else if (asset.status === 304) {
    // 304 には本文がないので Content-Type は付けず、キャッシュの期限だけを延ばす。
    headers.set("Cache-Control", IMMUTABLE_CACHE_CONTROL);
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
