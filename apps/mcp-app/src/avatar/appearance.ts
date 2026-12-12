import {
  AvatarManifestSchema,
  paletteId,
  readPalette,
  type AvatarParts,
  type AvatarManifest,
  type DiscoveryCollection,
} from "@alterneko/contracts";
import manifestJson from "../../../../assets/avatars/manifest.json";
import type { AssetConfig } from "../config.ts";

/** server と同じ assets/avatars/manifest.json を、読み込むときに検証する */
export const manifest: AvatarManifest =
  AvatarManifestSchema.parse(manifestJson);

/**
 * 見本の貼り紙の猫の配色。見本には猫がいないので、App の中の演出としてだけ初期配色の猫を見せる (ADR-033)。
 * contracts と DB には入れない
 */
export const SAMPLE_APPEARANCE_PRESET_ID = paletteId(manifest.defaults);

export type ResolvedAppearance = {
  /** 画面で猫を呼ぶ名前。avatarId では呼ばない (handoff の「守ること」) */
  label: string;
  /** 読む VRM。null ならシルエットで出す */
  vrmUrl: URL | null;
  /** 表示できる外見か */
  known: boolean;
  parts?: AvatarParts;
};

export const UNKNOWN_LABEL = "まだ知らない姿";

/**
 * 一覧のアイコンに使う配色。見本には書いた猫がいないので、初期配色の猫を出す (#115)。
 * App の中の演出だけで、contracts と DB に架空の sourceAvatar は作らない (ADR-033)。
 */
export const portraitPaletteOf = (
  discovery: DiscoveryCollection["discoveries"][number],
) =>
  discovery.origin === "sample"
    ? SAMPLE_APPEARANCE_PRESET_ID
    : discovery.sourceAvatar.appearancePresetId;

/** 保存された配色から、名前と VRM の URL を引く */
export const resolveAppearance = (
  palette: string,
  config: AssetConfig,
  avatarManifest: AvatarManifest = manifest,
): ResolvedAppearance => {
  const parts = readPalette(palette);
  if (!parts) return { label: UNKNOWN_LABEL, vrmUrl: null, known: false };
  const vrmUrl =
    config.vrmOverride ??
    (config.baseUrl ? new URL(avatarManifest.asset, config.baseUrl) : null);
  return {
    label: "Alterneko",
    vrmUrl,
    known: true,
    parts: config.vrmOverride ? undefined : parts,
  };
};
