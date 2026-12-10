import { AvatarManifestSchema } from "@alterneko/contracts";
import manifestJson from "../../../../assets/avatars/manifest.json";

/** App が描くのに使う外見。プリセットの ID をマニフェストで引いたもの */
export type Appearance = {
  presetId: string;
  /** 呼び名。外見だけを表す (例: 「ピンクの毛並みとリボン」) */
  label: string;
  /** 毛並みの色。分からない色 ID のときは undefined で、VRM の色のまま描く */
  furColor: number | undefined;
  accessoryIds: string[];
};

const manifest = AvatarManifestSchema.parse(manifestJson);

// 色 ID から実際の色への対応。マニフェストに書くか App に書くかは未決 (ADR-004)。実証実験では App に置く
const FUR_COLORS: Record<string, number> = {
  blue: 0x8fb4f0,
  pink: 0xf6a9c8,
  white: 0xf2efe9,
};

/** マニフェストにないプリセットでも、文章が読めるように呼び名を作る。「〇〇の子」と続けて読む */
const UNKNOWN_LABEL = "まだ知らない姿";

export const resolveAppearance = (presetId: string): Appearance => {
  const preset = manifest.presets.find(
    (candidate) => candidate.id === presetId,
  );
  if (!preset) {
    return {
      presetId,
      label: UNKNOWN_LABEL,
      furColor: undefined,
      accessoryIds: [],
    };
  }
  return {
    presetId,
    label: preset.label,
    furColor: FUR_COLORS[preset.colorId],
    accessoryIds: preset.accessoryIds,
  };
};

/** CSS 用の色。分からない色はグレー */
export const cssColor = (color: number | undefined) =>
  `#${(color ?? 0xb8b8b8).toString(16).padStart(6, "0")}`;
