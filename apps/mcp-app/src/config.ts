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
 * アセットの取得元を決める。
 *
 * - ビルドした App は、ビルド時の `VITE_AVATAR_URL` だけを見る。ホストの CSP の `connectDomains` に同じ origin が要る (#39)
 * - 開発サーバーでは、`VITE_AVATAR_URL` がなければ開発サーバー自身 (assets/avatars/ を /avatars/ で配る) を使う
 * - 開発サーバーを直接開いたときだけ、URL パラメーターの `vrm`、`motions` で上書きできる
 */
export const resolveAssetConfig = (options: {
  envBaseUrl: string | undefined;
  isDev: boolean;
  isStandalone: boolean;
  location: Pick<Location, "href" | "origin" | "search">;
}): AssetConfig => {
  const { envBaseUrl, isDev, isStandalone, location } = options;
  const baseUrl = asFolder(
    toUrl(envBaseUrl) ?? (isDev ? toUrl(location.origin) : null),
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

export const motionUrl = (
  config: AssetConfig,
  role: MotionRole,
): URL | null => {
  if (config.motionsDisabled) return null;
  const folder =
    config.motionsOverride ??
    (config.baseUrl && new URL("avatars/motions/", config.baseUrl));
  return folder ? new URL(`${role}.vrma`, folder) : null;
};
