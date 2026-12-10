/**
 * ビューの設定。ホストの外 (ブラウザで直接開いたとき) は URL パラメーターで切り替えられる。
 * ホストの中では URL パラメーターを使えないので、ビルド時の環境変数と既定値だけを使う。
 */
export type ViewConfig = {
  /** ホストの iframe の中で動いているか */
  isEmbedded: boolean;
  /** 共通の VRM の URL。ないときは VRM を読まずにシルエットで描く */
  avatarUrl: string | undefined;
  /** 3D の舞台の高さ (px) */
  stageHeight: number;
  /** 計測の表示 */
  debug: boolean;
  /** 負荷テストで並べる相手の猫の数。ホストの外でだけ使う。本物の発見とは関係ない */
  stressCount: number;
  /** アクセサリーの表示を上書きする (例: "cap,bag"、"all")。ホストの外でだけ使う */
  accessoryOverride: string[] | undefined;
};

const DEFAULT_STAGE_HEIGHT = 380;

export const readConfig = (): ViewConfig => {
  const isEmbedded = window.parent !== window;
  const params = isEmbedded
    ? new URLSearchParams()
    : new URLSearchParams(location.search);
  const envAvatarUrl = import.meta.env.VITE_AVATAR_URL as string | undefined;
  // vite の開発サーバーでは、gitignore したローカルの VRM を既定で読む (docs/task-force-A/poc-vrm-conversion.md)
  const devAvatarUrl = import.meta.env.DEV
    ? "/.local/kipfel-poc.vrm"
    : undefined;
  const vrmParam = params.get("vrm");
  const accessoryParam = params.get("acc");
  return {
    isEmbedded,
    avatarUrl:
      vrmParam === "none"
        ? undefined
        : (vrmParam ?? envAvatarUrl ?? devAvatarUrl),
    stageHeight: clampNumber(params.get("h"), DEFAULT_STAGE_HEIGHT, 200, 720),
    debug: params.has("debug"),
    stressCount: clampNumber(params.get("stress"), 0, 0, 12),
    accessoryOverride:
      accessoryParam === null ? undefined : accessoryParam.split(","),
  };
};

const clampNumber = (
  raw: string | null,
  fallback: number,
  min: number,
  max: number,
) => {
  const value = raw === null ? Number.NaN : Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
};
