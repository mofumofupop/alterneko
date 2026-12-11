import { AVATAR_ASSET_PATH_PREFIX } from "@alterneko/contracts";

/** .vrm と .vrma はどちらも glTF のバイナリ (GLB) */
const GLTF_BINARY_MIME_TYPE = "model/gltf-binary";

/** ファイル名に版を付けて、中身を変えたら名前を変える (ADR-025) ので、1 年のあいだ取り直さなくてよい */
const IMMUTABLE_CACHE_CONTROL = "public, max-age=31536000, immutable";

/** App の iframe は server と別の origin なので、どの origin からでも取得できるようにする */
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
} as const;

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
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, {
      status: 405,
      headers: {
        ...CORS_HEADERS,
        Allow: CORS_HEADERS["Access-Control-Allow-Methods"],
      },
    });
  }

  const asset = await assets.fetch(request);
  const headers = new Headers(asset.headers);
  for (const [name, value] of Object.entries(CORS_HEADERS)) {
    headers.set(name, value);
  }
  // リダイレクトなど、ファイルそのものでない応答には長いキャッシュを付けない。
  const isFile =
    (asset.status >= 200 && asset.status < 300) || asset.status === 304;
  if (isFile) {
    headers.set("Cache-Control", IMMUTABLE_CACHE_CONTROL);
    if (asset.status !== 304) {
      headers.set("Content-Type", GLTF_BINARY_MIME_TYPE);
    }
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
