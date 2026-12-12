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
