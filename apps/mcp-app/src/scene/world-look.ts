/**
 * ワールドの見た目。AI の猫たちが集まる、宙に浮いた円形のステージ。
 * 色はサービスのロゴ (ディープティールとミント) に寄せ、ライトとダークの 2 つを持つ。
 * 色は sRGB の 16 進数で書く。
 */
export type WorldTheme = "light" | "dark";

export type WorldPalette = {
  backdrop: {
    /** 真上の色 */
    top: number;
    /** 目の高さ (舞台の奥) の色 */
    middle: number;
    /** 足もとより下の色 */
    bottom: number;
    /** 舞台の奥と下ににじむ光の色と強さ */
    glow: number;
    glowStrength: number;
  };
  stage: {
    /** 舞台の上の面。中心とふち */
    center: number;
    edge: number;
    /** 側面の上と下 */
    sideTop: number;
    sideBottom: number;
    /** 上の面の模様 (同心円) の濃さ */
    patternAlpha: number;
  };
  /** 線や光に使う差し色。光る線では、芯のまわりににじむ光の色 */
  accent: number;
  /** 光る線の芯の色。ダークでは白に寄せて、発光して見せる */
  hot: number;
  /** 光る線のまわりのにじみの強さ */
  glowStrength: number;
  /** 光るもの (軌道のリング、粒、舞台の下の光) を足し合わせて光らせるか。暗い背景でだけ使う */
  additive: boolean;
  /** 光るものの濃さ (0〜1) */
  glowAlpha: number;
  hemisphere: { sky: number; ground: number; intensity: number };
  sun: { color: number; intensity: number };
  /** 後ろから当てる差し色の光。猫の輪郭を背景から浮かせる */
  rim: { color: number; intensity: number };
  shadow: { color: number; opacity: number };
};

/** ロゴの 2 色。画像から拾った近い値 */
export const brand = { teal: 0x0a3340, mint: 0x00dfc9 };

export const worldLook: Record<WorldTheme, WorldPalette> = {
  light: {
    backdrop: {
      top: 0xf7fcfc,
      middle: 0xdcf7f2,
      bottom: 0xb2f1e7,
      glow: 0x2ff0d8,
      glowStrength: 0.45,
    },
    stage: {
      center: 0xffffff,
      edge: 0xeef6f5,
      sideTop: 0xdcecea,
      sideBottom: 0xb9d6d3,
      patternAlpha: 0.6,
    },
    accent: brand.mint,
    hot: 0x00e0ca,
    glowStrength: 0.6,
    additive: false,
    glowAlpha: 0.9,
    hemisphere: { sky: 0xffffff, ground: 0xcfe9e4, intensity: 1.6 },
    sun: { color: 0xffffff, intensity: 1.3 },
    rim: { color: 0x7ff2df, intensity: 0.5 },
    shadow: { color: brand.teal, opacity: 0.28 },
  },
  dark: {
    backdrop: {
      top: 0x03141a,
      middle: brand.teal,
      bottom: 0x06262f,
      glow: brand.mint,
      glowStrength: 0.38,
    },
    stage: {
      center: 0x174a56,
      edge: 0x0d3742,
      sideTop: 0x0b2f38,
      sideBottom: 0x041a20,
      patternAlpha: 0.45,
    },
    accent: brand.mint,
    hot: 0xb4fff2,
    glowStrength: 0.65,
    additive: true,
    glowAlpha: 0.9,
    hemisphere: { sky: 0xd8fff8, ground: 0x0a3340, intensity: 1.25 },
    sun: { color: 0xffffff, intensity: 1.2 },
    rim: { color: brand.mint, intensity: 1.1 },
    shadow: { color: 0x000000, opacity: 0.45 },
  },
};
