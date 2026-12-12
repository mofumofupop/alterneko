import {
  ASSET_ORIGIN_META_NAME,
  AVATAR_ASSET_PATH_PREFIX,
  FONT_STYLESHEET_PATH,
} from "@alterneko/contracts";

/** 再生するモーションの役割。ファイルは `avatars/motions/<役割>.vrma` (#49) */
export const MOTION_ROLES = ["idle", "wave", "bow"] as const;
export type MotionRole = (typeof MOTION_ROLES)[number];

export type AssetConfig = {
  /** VRM と VRMA を取得する元。manifest の `asset` はここからの相対パス。null なら取得しない */
  baseUrl: URL | null;
  /** 開発用: すべての猫に使う VRM の URL。manifest の `asset` より優先する */
  vrmOverride: URL | null;
  /** 開発用: VRMA を探すフォルダの URL。null なら `<baseUrl>avatars/motions/` */
  motionsOverride: URL | null;
  /** 開発用: VRMA を読まない */
  motionsDisabled: boolean;
};

const toUrl = (value: string | null | undefined, base?: string) => {
  if (!value) return null;
  try {
    return new URL(value, base);
  } catch {
    return null;
  }
};

/** URL の末尾を / にそろえ、相対パスを足したときにフォルダとして扱われるようにする */
const asFolder = (url: URL | null) => {
  if (url && !url.pathname.endsWith("/")) url.pathname += "/";
  return url;
};

/**
 * server が App の HTML に書き込んだ、アセットを配る origin を読む (ADR-025)。
 * ホストを通さずに開いたときは書き込まれていないので undefined を返す。
 *
 * @example
 * readAssetOriginMeta(document); // => "https://alterneko.mfmf.moe"
 */
export const readAssetOriginMeta = (
  root: Pick<ParentNode, "querySelector">,
): string | undefined =>
  root.querySelector<HTMLMetaElement>(`meta[name="${ASSET_ORIGIN_META_NAME}"]`)
    ?.content;

/** http と https の URL だけを取得元として受け付ける */
const toHttpUrl = (value: string | null | undefined) => {
  const url = toUrl(value);
  return url && (url.protocol === "https:" || url.protocol === "http:")
    ? url
    : null;
};

/**
 * アセットの取得元を決める (ADR-025)。上から順に、最初に決まったものを使う。
 *
 * 1. server が App の HTML に書き込んだ origin (`metaOrigin`)。ホストの CSP の `connectDomains` にも同じ origin が入る
 * 2. ビルド時の `VITE_AVATAR_URL`。ブラウザで直接開く開発のため
 * 3. 開発サーバーなら、開発サーバー自身 (assets/avatars/ を /avatars/ で配る)
 * 4. どれもなければ取得せず、シルエットで出す
 *
 * 開発サーバーを直接開いたときだけ、URL パラメーターの `vrm`、`motions` で上書きできる。
 */
export const resolveAssetConfig = (options: {
  metaOrigin: string | undefined;
  envBaseUrl: string | undefined;
  isDev: boolean;
  isStandalone: boolean;
  location: Pick<Location, "href" | "origin" | "search">;
}): AssetConfig => {
  const { metaOrigin, envBaseUrl, isDev, isStandalone, location } = options;
  const baseUrl = asFolder(
    toHttpUrl(metaOrigin) ??
      toHttpUrl(envBaseUrl) ??
      (isDev ? toHttpUrl(location.origin) : null),
  );
  const params =
    isDev && isStandalone ? new URLSearchParams(location.search) : null;
  const motions = params?.get("motions");
  return {
    baseUrl,
    vrmOverride: toUrl(params?.get("vrm"), location.href),
    motionsOverride:
      motions === "none" ? null : asFolder(toUrl(motions, location.href)),
    motionsDisabled: motions === "none",
  };
};

/** VRMA の URL。`<取得元>/avatars/motions/<役割>.vrma` */
export const motionUrl = (
  config: AssetConfig,
  role: MotionRole,
): URL | null => {
  if (config.motionsDisabled) return null;
  const folder =
    config.motionsOverride ??
    (config.baseUrl &&
      new URL(`${AVATAR_ASSET_PATH_PREFIX.slice(1)}motions/`, config.baseUrl));
  return folder ? new URL(`${role}.vrma`, folder) : null;
};

/**
 * LINE Seed JP の `@font-face` をまとめた CSS の URL。`<取得元>/fonts/line-seed-jp.css` (ADR-036)。
 * 取得元がなければ null で、端末のふだんの書体で出す。
 */
export const fontStylesheetUrl = (config: AssetConfig): URL | null =>
  config.baseUrl && new URL(FONT_STYLESHEET_PATH.slice(1), config.baseUrl);
