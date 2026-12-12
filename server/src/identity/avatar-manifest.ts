import { paletteId, AvatarManifestSchema } from "@alterneko/contracts";
import manifestJson from "../../../assets/avatars/manifest.json";

/** 描画用モデルと初期色。assets/avatars/manifest.json を読み込むときに検証する */
export const manifest = AvatarManifestSchema.parse(manifestJson);

export const initialPalette = paletteId(manifest.defaults);

// 移行後も別のプレビューや切り替え中の旧 Worker が旧値を書くことがある。
// 発見画面には従来の見た目を表す5色を返す。欠損や未知の形式はそのまま検証に渡す。
export function displayPalette(value: string | null | undefined) {
  return value === "blue-glasses" ||
    value === "pink-ribbon" ||
    value === "white-plain"
    ? initialPalette
    : value;
}
