/**
 * ワールドの見た目。昼の屋外にし、小物は置かない (ADR-025)。
 * 色は sRGB の 16 進数で書く。
 */
export const worldLook = {
  sky: {
    /** 真上の色 */
    zenith: 0x7fb6ec,
    /** 地平線の色。霧の色にも使い、床の端を背景に溶かす */
    horizon: 0xe4eef3,
    /** 地平線から真上へ色が移る速さ。大きいほど地平線の近くだけが horizon になる */
    exponent: 0.55,
  },
  /** 霧が始まる距離と、背景と同じ色になる距離。本人の猫からの距離で書く */
  fog: { near: 1.5, far: 11 },
  ground: { color: 0xc9dbb0 },
  hemisphere: { sky: 0xffffff, ground: 0xb7c2a4, intensity: 1.5 },
  sun: {
    color: 0xfff6e8,
    intensity: 1.4,
    /** 光が来る向き (原点から見た光源の位置) */
    direction: [1.5, 3, 2.5] as const,
  },
  clouds: 0xffffff,
  /** 足元の影の濃さ (0〜1) */
  shadowOpacity: 0.32,
};
