import type { AvatarParts } from "@alterneko/contracts";
import { MToonMaterial, type VRM } from "@pixiv/three-vrm";
import { Color } from "three";
import { manifest } from "./appearance.ts";

type RGB = [number, number, number];
function rgb(hex: string): RGB {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

// Mint V4.7 の青緑の虹彩、瞳孔、縁を抽出。肌、白目、まつげ、光点は除く。
// 元の緑チャンネルを基準に上側の影と下側の明るいグラデーションを再現する。
export function paintIris(p: Uint8ClampedArray, base: RGB) {
  // 黒に近い指定でも虹彩と瞳孔の差が残るように明るさの下限を設ける。
  const floor = 32 + 24 * Math.max(0, 1 - Math.max(...base) / 100);
  const mid = base.map((c) => floor + c * 0.82);
  for (let i = 0; i < p.length; i += 4) {
    const r = p[i],
      g = p[i + 1],
      b = p[i + 2];
    if (g < 76 || g - r < 22 || b > g + 16) continue;
    const light = Math.max(0, (g - 218) / 37);
    // 元画像の縁は G=86、瞳孔は G=95。境界も同じ曲線で連続的に着色する。
    const shade =
      g < 130
        ? 0.2 + (Math.max(0, g - 86) * (130 / 218 - 0.2)) / 44
        : Math.min(1, g / 218);
    for (let k = 0; k < 3; k++) {
      p[i + k] = mid[k] * shade + (255 - mid[k]) * light * 0.58;
    }
  }
}

// 髪と服の画像に描かれた青緑の印を、地色の変更から分離する。
export function paintFabric(
  p: Uint8ClampedArray,
  base: RGB,
  original: RGB,
  accent: RGB,
  changeBase: boolean,
  changeAccent: boolean,
) {
  for (let i = 0; i < p.length; i += 4) {
    const mask = Math.max(0, Math.min(1, (p[i + 1] - p[i] - 50) / 120));
    if ((mask === 1 && !changeAccent) || (mask === 0 && !changeBase)) continue;
    for (let k = 0; k < 3; k++) {
      const diffuse = changeBase
        ? (base[k] * p[i + k]) / original[k]
        : p[i + k];
      p[i + k] =
        diffuse * (1 - mask) + (changeAccent ? accent[k] : p[i + k]) * mask;
    }
  }
}

function recolor(
  m: MToonMaterial,
  key: "hair" | "hoodie" | "iris",
  parts: AvatarParts,
  defaults: AvatarParts,
) {
  const changeBase = parts[key] !== defaults[key],
    changeAccent = parts.accent !== defaults.accent;
  if (!changeBase && (key === "iris" || !changeAccent)) return;
  const map = m.map;
  if (!map) return;
  const image = map.image as HTMLImageElement;
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(image, 0, 0);
  const base = rgb(parts[key]);
  if (key === "iris") {
    // 3列2行の表情アトラス。開眼と半目のセルの目元だけを処理する。
    for (const cell of [0, 1, 3, 4]) {
      const x = (cell % 3) * 1024 + 170,
        y = Math.floor(cell / 3) * 1024 + 423;
      const block = ctx.getImageData(x, y, 684, 250);
      paintIris(block.data, base);
      ctx.putImageData(block, x, y);
    }
  } else {
    const block = ctx.getImageData(0, 0, canvas.width, canvas.height);
    paintFabric(
      block.data,
      base,
      rgb(defaults[key]),
      rgb(parts.accent),
      changeBase,
      changeAccent,
    );
    ctx.putImageData(block, 0, 0);
  }
  // 表情バインドが参照する Texture は保持する。画像の実体はこの個体内で共有する。
  for (const texture of [map, m.shadeMultiplyTexture, m.emissiveMap]) {
    if (!texture) continue;
    texture.image = canvas;
    texture.needsUpdate = true;
  }
}

export function tint(vrm: VRM, parts: AvatarParts) {
  const defaults = manifest.presets[0].parts;
  for (const m of vrm.materials ?? []) {
    if (!(m instanceof MToonMaterial) || m.isOutline) continue;
    switch (m.name) {
      case "Mint.lid":
        recolor(m, "iris", parts, defaults);
        break;
      case "V4.Pearl":
        recolor(m, "hair", parts, defaults);
        break;
      case "V4.Fleece":
        recolor(m, "hoodie", parts, defaults);
        break;
      case "V4.Tail":
      case "V4.Pleats":
      case "V4.Tips": {
        const key =
          m.name === "V4.Tail"
            ? "hair"
            : m.name === "V4.Pleats"
              ? "skirt"
              : "accent";
        if (parts[key] === defaults[key]) break;
        const color = new Color(parts[key]);
        const old = new Color(defaults[key]);
        const factor = new Color(
          color.r / old.r,
          color.g / old.g,
          color.b / old.b,
        );
        m.color.copy(color);
        m.shadeColorFactor.multiply(factor);
        m.emissive.multiply(factor);
      }
    }
  }
}
