import * as THREE from "three";

// ワールドは外部のファイルを読まない (ホストの CSP で外から取れるのは VRM と VRMA の配信元だけにする)。
// テクスチャはすべて canvas で作る。

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("canvas の 2D コンテキストを取れませんでした");
  return { canvas, context };
}

/** 決まった並びの乱数。読み込むたびに模様が変わらないようにする */
function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * 足元の丸い影。中心が濃く、ふちが透明になる。
 * alphaMap として使い、three.js は alphaMap の緑のチャンネルを読むので、白黒の濃淡で描く
 */
export function createBlobShadowTexture() {
  const size = 64;
  const { canvas, context } = createCanvas(size, size);
  const gradient = context.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, "rgb(255,255,255)");
  gradient.addColorStop(0.45, "rgb(166,166,166)");
  gradient.addColorStop(1, "rgb(0,0,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

/**
 * 床のごく薄い模様。白に近い明るさの濃淡だけを描き、色はマテリアルの color で付ける。
 * repeat で敷き詰めるので、上下左右がつながるように描く。
 */
export function createGroundTexture(pattern: "speckle" | "planks") {
  const size = 128;
  const { canvas, context } = createCanvas(size, size);
  const random = seededRandom(51);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  if (pattern === "speckle") {
    for (let i = 0; i < 40; i += 1) {
      const shade = 238 + Math.floor(random() * 12);
      context.fillStyle = `rgb(${shade},${shade},${shade})`;
      const radius = 1 + random() * 2.5;
      const x = random() * size;
      const y = random() * size;
      // 端をまたぐ点は反対側にも描き、継ぎ目を出さない
      for (const dx of [-size, 0, size]) {
        for (const dy of [-size, 0, size]) {
          context.beginPath();
          context.arc(x + dx, y + dy, radius, 0, Math.PI * 2);
          context.fill();
        }
      }
    }
  } else {
    const plankCount = 4;
    const plankHeight = size / plankCount;
    for (let i = 0; i < plankCount; i += 1) {
      const shade = 236 + Math.floor(random() * 16);
      context.fillStyle = `rgb(${shade},${shade},${shade})`;
      context.fillRect(0, i * plankHeight, size, plankHeight);
      context.fillStyle = "rgb(222,222,222)";
      context.fillRect(0, i * plankHeight, size, 1.5);
      // 板の継ぎ目。段ごとにずらす
      const seam = ((i * 0.37 + 0.2) % 1) * size;
      context.fillRect(seam, i * plankHeight, 1.5, plankHeight);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

/** 雲 1 つ。丸を重ねてふちをぼかす */
export function createCloudTexture() {
  const width = 256;
  const height = 96;
  const { canvas, context } = createCanvas(width, height);
  const random = seededRandom(7);
  context.filter = "blur(6px)";
  context.fillStyle = "rgba(255,255,255,0.9)";
  for (let i = 0; i < 9; i += 1) {
    const x = 50 + random() * (width - 100);
    const radius = 18 + random() * 20;
    const y = height - 22 - radius * 0.6 - random() * 10;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
