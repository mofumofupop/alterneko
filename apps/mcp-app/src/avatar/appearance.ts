import {
  AvatarManifestSchema,
  readPalette,
  type AvatarParts,
  type AvatarManifest,
} from "@alterneko/contracts";
import manifestJson from "../../../../assets/avatars/manifest.json";
import type { AssetConfig } from "../config.ts";

/** server と同じ assets/avatars/manifest.json を、読み込むときに検証する */
export const manifest: AvatarManifest =
  AvatarManifestSchema.parse(manifestJson);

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

/** 外見のプリセットの ID から、名前と VRM の URL を引く */
export const resolveAppearance = (
  presetId: string,
  config: AssetConfig,
  avatarManifest: AvatarManifest = manifest,
): ResolvedAppearance => {
  const custom = readPalette(presetId);
  const preset = custom
    ? { ...avatarManifest.presets[0], label: "自由配色", parts: custom }
    : avatarManifest.presets.find((candidate) => candidate.id === presetId);
  if (!preset) return { label: UNKNOWN_LABEL, vrmUrl: null, known: false };
  const vrmUrl =
    config.vrmOverride ??
    (config.baseUrl ? new URL(preset.asset, config.baseUrl) : null);
  return {
    label: preset.label,
    vrmUrl,
    known: true,
    parts: config.vrmOverride ? undefined : preset.parts,
  };
};
