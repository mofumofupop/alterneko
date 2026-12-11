/**
 * ワールドの見た目の案。どれを使うかは、スクリーンショットを見て A 担当が決める (#51)。
 * 色は sRGB の 16 進数で書く。
 */
export type WorldTheme = {
  label: string;
  sky: {
    /** 真上の色 */
    zenith: number;
    /** 地平線の色。霧の色にも使い、床の端を背景に溶かす */
    horizon: number;
    /** 地平線から真上へ色が移る速さ。大きいほど地平線の近くだけが horizon になる */
    exponent: number;
  };
  /** 霧が始まる距離と、背景と同じ色になる距離。本人の猫からの距離で書く */
  fog: { near: number; far: number };
  ground: {
    color: number;
    pattern: "speckle" | "planks";
  };
  hemisphere: { sky: number; ground: number; intensity: number };
  sun: {
    color: number;
    intensity: number;
    /** 光が来る向き (原点から見た光源の位置) */
    direction: readonly [number, number, number];
  };
  /** 雲の色。null なら雲を置かない */
  clouds: number | null;
  /** 足元の影の濃さ (0〜1) */
  shadowOpacity: number;
};

export const worldThemes = {
  day: {
    label: "昼",
    sky: { zenith: 0x7fb6ec, horizon: 0xe4eef3, exponent: 0.55 },
    fog: { near: 1.5, far: 11 },
    ground: { color: 0xc9dbb0, pattern: "speckle" },
    hemisphere: { sky: 0xffffff, ground: 0xb7c2a4, intensity: 1.5 },
    sun: { color: 0xfff6e8, intensity: 1.4, direction: [1.5, 3, 2.5] },
    clouds: 0xffffff,
    shadowOpacity: 0.32,
  },
  evening: {
    label: "夕方",
    sky: { zenith: 0x6c78b8, horizon: 0xf6c49a, exponent: 0.45 },
    fog: { near: 1.5, far: 10 },
    ground: { color: 0xd9c0a4, pattern: "speckle" },
    hemisphere: { sky: 0xffe2c8, ground: 0x8f7d8c, intensity: 1.35 },
    sun: { color: 0xffc58f, intensity: 1.5, direction: [-2.5, 1.6, 1.8] },
    clouds: 0xffd8c0,
    shadowOpacity: 0.36,
  },
  indoor: {
    label: "室内",
    sky: { zenith: 0xf1e3d2, horizon: 0xf7eee4, exponent: 0.8 },
    fog: { near: 2, far: 12 },
    ground: { color: 0xd8b996, pattern: "planks" },
    hemisphere: { sky: 0xfff3e2, ground: 0xb89a80, intensity: 1.6 },
    sun: { color: 0xfff0dc, intensity: 1.1, direction: [0.8, 3, 2] },
    clouds: null,
    shadowOpacity: 0.3,
  },
} as const satisfies Record<string, WorldTheme>;

export type WorldThemeId = keyof typeof worldThemes;

export function isWorldThemeId(value: string): value is WorldThemeId {
  return Object.hasOwn(worldThemes, value);
}
