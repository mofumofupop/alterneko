import * as THREE from "three";

// ワールドは外部のファイルを読まない (ホストの CSP で外から取れるのは VRM と VRMA の配信元だけにする)。
// テクスチャはすべて canvas で作る。

/**
 * 中心が白く、ふちが黒い丸。alphaMap として使い、three.js は alphaMap の緑のチャンネルを読むので、
 * 白黒の濃淡で描く。middle は半径の 45% の位置の明るさ (0〜255)
 */
function createRadialAlphaTexture(size: number, middle: number) {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas の 2D コンテキストを取れませんでした");
  const half = size / 2;
  const gradient = context.createRadialGradient(
    half,
    half,
    0,
    half,
    half,
    half,
  );
  gradient.addColorStop(0, "rgb(255,255,255)");
  gradient.addColorStop(0.45, `rgb(${middle},${middle},${middle})`);
  gradient.addColorStop(1, "rgb(0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/** 足もとの丸い影。中心が濃く、ふちが透明になる */
export function createBlobShadowTexture() {
  return createRadialAlphaTexture(64, 166);
}

/** 舞台の下ににじむ光。ふちへ向かってなだらかに消える */
export function createGlowTexture() {
  return createRadialAlphaTexture(128, 70);
}
