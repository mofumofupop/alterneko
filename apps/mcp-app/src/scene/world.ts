import * as THREE from "three";
import { seededRandom } from "./noise.ts";
import {
  createBlobShadowTexture,
  createGlowTexture,
} from "./world-textures.ts";
import { worldLook, type WorldPalette, type WorldTheme } from "./world-look.ts";

/**
 * 猫を立たせる場所。position.y は舞台の上の面の高さ (0)。
 * yaw は、+Z を向いたモデル (VRM 1.0 の向き。VRM 0.x は VRMUtils.rotateVRM0 で回してから) を回す rotation.y。
 */
export type Spot = {
  readonly position: THREE.Vector3;
  readonly yaw: number;
};

/**
 * 舞台に立たせる猫の並べ方。
 * encounter は、手前の本人の猫と奥の相手の猫 partnerCount 体 (出会いの「ただいま」)。
 * center は、舞台の中心に立つ猫 1 体 (配色のプレビュー。#119)。
 */
export type StageLayout =
  | { kind: "encounter"; partnerCount: number }
  | { kind: "center" };

export type World = {
  /** 本人の猫の場所。手前に立ち、カメラ (ご主人) のほうを向く */
  readonly viewerSpot: Spot;
  /** 舞台の中心。猫を 1 体だけ立たせるときに使い、カメラ (ご主人) のほうを向く */
  readonly centerSpot: Spot;
  /** 相手の猫の場所。本人の後ろに 2 段で並ぶ。count は 0〜5 に丸める */
  partnerSpots(count: number): Spot[];
  /**
   * カメラの位置と画角を決め、カメラが見る点を返す。舞台の幅が変わったら (camera.aspect を変えたあとに) 呼び直す。
   * layout の猫がすべて切れずに収まる距離まで下がる。
   */
  frame(camera: THREE.PerspectiveCamera, layout: StageLayout): THREE.Vector3;
  /** 背景をカメラに合わせる。frame のあとにカメラを動かしたら呼ぶ */
  followCamera(camera: THREE.PerspectiveCamera): void;
  /** 足もとの丸い影を target の子として足す。target の原点が舞台に立つ位置であること */
  addBlobShadow(target: THREE.Object3D, radius?: number): THREE.Mesh;
  /** ライトとダークを切り替える。作り直さずに色だけを変える */
  setTheme(theme: WorldTheme): void;
  /** リングや光の粒などの動くもの。prefers-reduced-motion のときは動かさない */
  update(deltaSeconds: number): void;
  dispose(): void;
};

/** 猫 1 体が収まる箱の大きさ。耳と、手を振ったときの腕の分を含めて少し大きめに取る */
const actorHalfWidth = 0.4;
const actorHeight = 1.2;
const actorHalfDepth = 0.3;

/**
 * 出会いの場面で、カメラが猫を見る向き (注視点からカメラへの向き)。正面のわずかに右から、20° ほど見下ろす。
 * 後ろの段の猫の顔が、前の段の猫の頭の上に出るようにする (ADR-042)
 */
const groupCameraDirection = new THREE.Vector3(0.05, 0.38, 1).normalize();
/** 猫 1 体だけのとき (配色のプレビュー) の向き。わずかに右上から、ほぼ目の高さで見る */
const singleCameraDirection = new THREE.Vector3(0.1, 0.09, 1).normalize();
const cameraFov = 30;
/** 画面の端からこの割合の内側に収める */
const frameMargin = 0.9;

const backdropRadius = 70;

/** 円形の舞台の中心と半径。猫が立ちうる場所 (相手が 5 体のときも) がすべて内側に入る */
const stageCenter = new THREE.Vector3(0.2, 0, -0.7);
const stageRadius = 2.35;
const stageDepth = 0.22;

/** 本人の猫の場所。集合写真の前の段の真ん中に立ち、カメラ (ご主人) のほうを向く */
const viewerSpot: Spot = {
  position: new THREE.Vector3(stageCenter.x, 0, 0.7),
  yaw: 0,
};

/** 相手の猫が向く先。ご主人 (カメラ) のあたり */
const partnerFacingTarget = new THREE.Vector3(0, 0, 8);

/** 相手の猫が立つ段の奥行き (z)。中の段は本人のすぐ後ろ、後ろの段はそのさらに後ろ */
const middleRowZ = -0.2;
const backRowZ = -1.3;
/** 中の段の左右のずれ。本人の肩と重ならない幅 */
const middleRowX = 0.75;

/**
 * 相手の人数ごとの並び (集合写真。ADR-042)。x は本人からの左右のずれで、一覧の順に埋める。
 * 一覧の前のほうの相手ほど、本人に近い中の段に立つ。後ろの段の猫は、前の段の猫のすき間か頭の上に顔が出る位置に置く
 */
const partnerRows: Record<number, { x: number; z: number }[]> = {
  0: [],
  1: [{ x: middleRowX, z: middleRowZ }],
  2: [
    { x: -middleRowX, z: middleRowZ },
    { x: middleRowX, z: middleRowZ },
  ],
  3: [
    { x: -middleRowX, z: middleRowZ },
    { x: middleRowX, z: middleRowZ },
    { x: 0, z: backRowZ },
  ],
  4: [
    { x: -middleRowX, z: middleRowZ },
    { x: middleRowX, z: middleRowZ },
    { x: -0.45, z: backRowZ },
    { x: 0.45, z: backRowZ },
  ],
  5: [
    { x: -middleRowX, z: middleRowZ },
    { x: middleRowX, z: middleRowZ },
    { x: -1.2, z: backRowZ },
    { x: 0, z: backRowZ },
    { x: 1.2, z: backRowZ },
  ],
};

function computePartnerSpots(count: number): Spot[] {
  const n = Math.max(0, Math.min(5, Math.floor(count)));
  return (partnerRows[n] ?? []).map(({ x, z }) =>
    spotFacingFront(new THREE.Vector3(viewerSpot.position.x + x, 0, z)),
  );
}

function spotFacingFront(position: THREE.Vector3): Spot {
  return {
    position,
    yaw: Math.atan2(
      partnerFacingTarget.x - position.x,
      partnerFacingTarget.z - position.z,
    ),
  };
}

const centerSpot = spotFacingFront(stageCenter.clone().setY(0));

/** layout で舞台に立つ猫の場所 */
function spotsOf(layout: StageLayout): Spot[] {
  return layout.kind === "center"
    ? [centerSpot]
    : [viewerSpot, ...computePartnerSpots(layout.partnerCount)];
}

/** シェーダーの最後に入れる、トーンマッピングと色空間の変換 */
const outputChunks = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

/**
 * 光る線を描く関数。core は線の芯 (fwidth で画面の大きさに関係なくなめらかにする)、
 * halo は芯のまわりににじむ光で、距離 spread (m) ごとに 1/e に弱まる
 */
const glowChunk = /* glsl */ `
  // 線の芯。w は 1 ピクセルあたりの d の変わり方で、縁をなめらかにする幅に使う
  float coreWith(float d, float width, float w) {
    return 1.0 - smoothstep(width, width + w * 1.5, abs(d));
  }
  float core(float d, float width) {
    return coreWith(d, width, fwidth(d));
  }
  float halo(float d, float spread) {
    return exp(-abs(d) / spread);
  }
`;

/** 頂点のモデル座標の xz を渡すだけの頂点シェーダー */
const planarVertexShader = /* glsl */ `
  varying vec2 vPlanar;
  void main() {
    vPlanar = position.xz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/** 背景。上下とも色のグラデーションで、地平線は作らない。舞台の奥と下に差し色の光をにじませる */
function createBackdrop() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      top: { value: new THREE.Color() },
      middle: { value: new THREE.Color() },
      bottom: { value: new THREE.Color() },
      glow: { value: new THREE.Color() },
      glowStrength: { value: 0 },
      glowDirection: { value: new THREE.Vector3(0, -0.2, -1).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    // なだらかな色の変化に縞が出ないよう、画素ごとにごく小さな揺らぎを足す
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 middle;
      uniform vec3 bottom;
      uniform vec3 glow;
      uniform float glowStrength;
      uniform vec3 glowDirection;
      varying vec3 vWorldPosition;
      void main() {
        vec3 direction = normalize(vWorldPosition - cameraPosition);
        float height = direction.y;
        vec3 color = height > 0.0
          ? mix(middle, top, smoothstep(0.0, 0.55, height))
          : mix(middle, bottom, smoothstep(0.0, 0.35, -height));
        float toward = max(dot(direction, glowDirection), 0.0);
        float halo = pow(toward, 10.0) * 0.8 + pow(toward, 2.5) * 0.25;
        color = mix(color, glow, clamp(halo * glowStrength, 0.0, 1.0));
        float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        color += (dither - 0.5) / 255.0;
        gl_FragColor = vec4(color, 1.0);
        ${outputChunks}
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const backdrop = new THREE.Mesh(
    new THREE.SphereGeometry(backdropRadius, 32, 16),
    material,
  );
  backdrop.name = "world-backdrop";
  backdrop.renderOrder = -1;
  // カメラに付いて回るので、視錐台で外さない
  backdrop.frustumCulled = false;
  return { backdrop, material };
}

/** 舞台の上の面。中心から外へ色を移し、細い同心円と、ふちの光る線を描く */
function createStageTop() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      center: { value: new THREE.Color() },
      edge: { value: new THREE.Color() },
      accent: { value: new THREE.Color() },
      hot: { value: new THREE.Color() },
      glowStrength: { value: 0 },
      patternAlpha: { value: 0 },
      radius: { value: stageRadius },
    },
    vertexShader: planarVertexShader,
    fragmentShader: /* glsl */ `
      uniform vec3 center;
      uniform vec3 edge;
      uniform vec3 accent;
      uniform vec3 hot;
      uniform float glowStrength;
      uniform float patternAlpha;
      uniform float radius;
      varying vec2 vPlanar;
      ${glowChunk}

      void main() {
        float r = length(vPlanar);
        float n = r / radius;
        vec3 color = mix(center, edge, smoothstep(0.1, 1.0, n));

        // 0.8m おきのごく細い同心円。猫の立つ真ん中あたりには引かない
        float spacing = 0.8;
        float ringDistance = (fract(r / spacing + 0.5) - 0.5) * spacing;
        float ringMask = smoothstep(0.35, 0.6, n) * (1.0 - smoothstep(0.85, 0.9, n));
        // ringDistance は線と線の中間で値が飛ぶので、その fwidth を使うと中間にも線が出る。
        // 飛ばない r の fwidth で縁の幅を決める
        float rings = coreWith(ringDistance, 0.004, fwidth(r)) * ringMask * patternAlpha;
        float ringGlow = halo(ringDistance, 0.02) * ringMask * patternAlpha * 0.35;

        // ふちの光る線。まわりの面にも光が広がる
        float rimDistance = r - radius * 0.965;
        float rim = core(rimDistance, 0.007);
        float rimGlow = halo(rimDistance, 0.05) * 0.7 + halo(rimDistance, 0.25) * 0.12;

        color = mix(color, accent, clamp((ringGlow + rimGlow) * glowStrength + rings * 0.6, 0.0, 1.0));
        color = mix(color, hot, rim);
        gl_FragColor = vec4(color, 1.0);
        ${outputChunks}
      }
    `,
  });
  const top = new THREE.Mesh(
    new THREE.CircleGeometry(stageRadius, 128).rotateX(-Math.PI / 2),
    material,
  );
  top.name = "world-stage-top";
  return { top, material };
}

/** 舞台の側面。下へ向かって細くなり、上のふちに差し色の帯を巻く */
function createStageSide() {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      sideTop: { value: new THREE.Color() },
      sideBottom: { value: new THREE.Color() },
      accent: { value: new THREE.Color() },
      hot: { value: new THREE.Color() },
      glowStrength: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying float vHeight;
      void main() {
        vHeight = uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 sideTop;
      uniform vec3 sideBottom;
      uniform vec3 accent;
      uniform vec3 hot;
      uniform float glowStrength;
      varying float vHeight;
      ${glowChunk}
      void main() {
        vec3 color = mix(sideBottom, sideTop, smoothstep(0.0, 0.9, vHeight));
        // 帯の芯と、上下ににじむ光。距離は m で測る
        float d = (vHeight - 0.72) * ${stageDepth.toFixed(3)};
        color = mix(color, accent, clamp(halo(d, 0.025) * glowStrength, 0.0, 1.0));
        color = mix(color, hot, core(d, 0.005));
        gl_FragColor = vec4(color, 1.0);
        ${outputChunks}
      }
    `,
  });
  const side = new THREE.Mesh(
    new THREE.CylinderGeometry(
      stageRadius,
      stageRadius * 0.9,
      stageDepth,
      128,
      1,
      true,
    ).translate(0, -stageDepth / 2, 0),
    material,
  );
  side.name = "world-stage-side";
  return { side, material };
}

/** 光るものに使う、差し色 1 色の半透明のマテリアルの共通の設定 */
const glowMaterialOptions = {
  transparent: true,
  depthWrite: false,
} as const;

/**
 * 舞台のまわりを回る、光る点線の軌道のリング。radius の位置に太さ width の芯を引き、
 * まわりに光をにじませる。count は 1 周の点の数、duty は点の長さの割合
 */
function createOrbit(
  radius: number,
  width: number,
  count: number,
  duty: number,
  height: number,
) {
  const spread = 0.12;
  const material = new THREE.ShaderMaterial({
    ...glowMaterialOptions,
    uniforms: {
      accent: { value: new THREE.Color() },
      hot: { value: new THREE.Color() },
      alpha: { value: 0 },
      glowStrength: { value: 0 },
    },
    vertexShader: planarVertexShader,
    fragmentShader: /* glsl */ `
      uniform vec3 accent;
      uniform vec3 hot;
      uniform float alpha;
      uniform float glowStrength;
      varying vec2 vPlanar;
      ${glowChunk}
      void main() {
        float d = length(vPlanar) - ${radius.toFixed(3)};
        float lineCore = core(d, ${(width / 2).toFixed(4)});
        float lineGlow = halo(d, 0.025) * glowStrength * (1.0 - smoothstep(${(spread * 0.6).toFixed(3)}, ${spread.toFixed(3)}, abs(d)));
        float angle = atan(vPlanar.y, vPlanar.x) / 6.2831853 + 0.5;
        float t = fract(angle * ${count.toFixed(1)});
        float w = fwidth(t);
        float dash = smoothstep(0.0, w * 1.5, t) * (1.0 - smoothstep(${duty.toFixed(3)} - w * 1.5, ${duty.toFixed(3)}, t));
        vec3 color = mix(accent, hot, lineCore);
        gl_FragColor = vec4(color, clamp(lineCore + lineGlow, 0.0, 1.0) * dash * alpha);
        ${outputChunks}
      }
    `,
    side: THREE.DoubleSide,
  });
  const orbit = new THREE.Mesh(
    new THREE.RingGeometry(radius - spread, radius + spread, 256, 1).rotateX(
      -Math.PI / 2,
    ),
    material,
  );
  orbit.position.y = height;
  orbit.name = "world-orbit";
  return { orbit, material };
}

/** 舞台のまわりをゆっくり昇っていく光の粒 */
function createMotes() {
  const random = seededRandom(17);
  const count = 50;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    // 舞台の外側を囲むように置く。カメラが見る奥の側に多くする
    const angle = Math.PI + (random() - 0.5) * Math.PI * 1.7;
    const distance = stageRadius + 0.4 + random() * 5;
    positions[i * 3] = stageCenter.x + Math.sin(angle) * distance;
    positions[i * 3 + 1] = random();
    positions[i * 3 + 2] = stageCenter.z + Math.cos(angle) * distance;
    seeds[i] = random();
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
  const material = new THREE.ShaderMaterial({
    ...glowMaterialOptions,
    uniforms: {
      accent: { value: new THREE.Color() },
      hot: { value: new THREE.Color() },
      alpha: { value: 0 },
      time: { value: 0 },
      pixelRatio: { value: Math.min(window.devicePixelRatio, 2) },
    },
    // position.y は 0〜1 の始まりの位置。舞台の下から上へ昇り、上で消えて下から出直す
    vertexShader: /* glsl */ `
      attribute float seed;
      uniform float time;
      uniform float pixelRatio;
      varying float vFade;
      void main() {
        float speed = 0.04 + seed * 0.05;
        float t = fract(position.y + time * speed);
        vec3 moved = vec3(position.x, mix(-2.5, 3.5, t), position.z);
        vFade = smoothstep(0.0, 0.2, t) * (1.0 - smoothstep(0.75, 1.0, t))
          * (0.55 + 0.45 * sin(time * (1.0 + seed * 2.0) + seed * 40.0));
        vec4 mvPosition = modelViewMatrix * vec4(moved, 1.0);
        gl_PointSize = (14.0 + seed * 16.0) * pixelRatio / -mvPosition.z;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 accent;
      uniform vec3 hot;
      uniform float alpha;
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float spot = 1.0 - smoothstep(0.08, 0.5, d);
        float center = 1.0 - smoothstep(0.05, 0.15, d);
        gl_FragColor = vec4(mix(accent, hot, center), spot * spot * vFade * alpha);
        ${outputChunks}
      }
    `,
  });
  const motes = new THREE.Points(geometry, material);
  motes.name = "world-motes";
  motes.frustumCulled = false;
  return { motes, material };
}

/**
 * 猫を立たせるワールドを scene に組み立てる。宙に浮いた円形のステージ、背景、光、足もとの影を持つ。
 * 外部のファイルは読まず、コードと canvas だけで作る。猫の表示とは別に差し替えられるよう、
 * 猫の場所とカメラの決め方はこのモジュールが持ち、舞台はそれを読む。
 */
export function createWorld(scene: THREE.Scene, theme: WorldTheme): World {
  const root = new THREE.Group();
  root.name = "world";

  const { backdrop, material: backdropMaterial } = createBackdrop();
  root.add(backdrop);

  const stage = new THREE.Group();
  stage.name = "world-stage";
  stage.position.copy(stageCenter);
  root.add(stage);

  const { top, material: topMaterial } = createStageTop();
  const { side, material: sideMaterial } = createStageSide();
  stage.add(top, side);

  // 舞台の下ににじむ光。宙に浮いて見えるようにする
  const underGlowTexture = createGlowTexture();
  const underGlowMaterial = new THREE.MeshBasicMaterial({
    ...glowMaterialOptions,
    alphaMap: underGlowTexture,
  });
  const underGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(stageRadius * 3.6, stageRadius * 3.6).rotateX(
      -Math.PI / 2,
    ),
    underGlowMaterial,
  );
  underGlow.name = "world-under-glow";
  underGlow.position.y = -0.9;
  stage.add(underGlow);

  const orbits = new THREE.Group();
  const innerOrbit = createOrbit(stageRadius + 0.2, 0.01, 40, 0.8, -0.06);
  const outerOrbit = createOrbit(stageRadius + 0.65, 0.007, 12, 0.86, -0.32);
  orbits.add(innerOrbit.orbit, outerOrbit.orbit);
  stage.add(orbits);

  const { motes, material: motesMaterial } = createMotes();
  root.add(motes);

  const hemisphere = new THREE.HemisphereLight();
  root.add(hemisphere);
  const sun = new THREE.DirectionalLight();
  sun.position.set(1.5, 3, 2.5);
  root.add(sun);
  const rim = new THREE.DirectionalLight();
  rim.position.set(-1.2, 2.2, -4);
  root.add(rim);

  scene.add(root);

  const shadowTexture = createBlobShadowTexture();
  const shadowGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    alphaMap: shadowTexture,
    transparent: true,
    depthWrite: false,
    // 舞台の面との Z ファイティングを避ける
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const shadows = new Set<THREE.Mesh>();

  /** 差し色で光るもの。ダークでは足し合わせて光らせる */
  const glowing = [
    underGlowMaterial,
    innerOrbit.material,
    outerOrbit.material,
    motesMaterial,
  ];

  const applyTheme = (palette: WorldPalette) => {
    const set = (uniform: { value: THREE.Color }, color: number) =>
      uniform.value.setHex(color);
    const { backdrop: bg, stage: st } = palette;
    const u = backdropMaterial.uniforms;
    set(u.top, bg.top);
    set(u.middle, bg.middle);
    set(u.bottom, bg.bottom);
    set(u.glow, bg.glow);
    u.glowStrength.value = bg.glowStrength;

    set(topMaterial.uniforms.center, st.center);
    set(topMaterial.uniforms.edge, st.edge);
    set(topMaterial.uniforms.accent, palette.accent);
    set(topMaterial.uniforms.hot, palette.hot);
    topMaterial.uniforms.glowStrength.value = palette.glowStrength;
    topMaterial.uniforms.patternAlpha.value = st.patternAlpha;

    set(sideMaterial.uniforms.sideTop, st.sideTop);
    set(sideMaterial.uniforms.sideBottom, st.sideBottom);
    set(sideMaterial.uniforms.accent, palette.accent);
    set(sideMaterial.uniforms.hot, palette.hot);
    sideMaterial.uniforms.glowStrength.value = palette.glowStrength;

    underGlowMaterial.color.setHex(palette.accent);
    underGlowMaterial.opacity = palette.glowAlpha * 0.6;
    for (const material of [
      innerOrbit.material,
      outerOrbit.material,
      motesMaterial,
    ]) {
      set(material.uniforms.accent, palette.accent);
      set(material.uniforms.hot, palette.hot);
    }
    innerOrbit.material.uniforms.glowStrength.value = palette.glowStrength;
    outerOrbit.material.uniforms.glowStrength.value = palette.glowStrength;
    innerOrbit.material.uniforms.alpha.value = palette.glowAlpha * 0.7;
    outerOrbit.material.uniforms.alpha.value = palette.glowAlpha * 0.4;
    motesMaterial.uniforms.alpha.value = palette.glowAlpha * 0.6;
    for (const material of glowing) {
      const blending = palette.additive
        ? THREE.AdditiveBlending
        : THREE.NormalBlending;
      if (material.blending !== blending) {
        material.blending = blending;
        material.needsUpdate = true;
      }
    }

    hemisphere.color.setHex(palette.hemisphere.sky);
    hemisphere.groundColor.setHex(palette.hemisphere.ground);
    hemisphere.intensity = palette.hemisphere.intensity;
    sun.color.setHex(palette.sun.color);
    sun.intensity = palette.sun.intensity;
    rim.color.setHex(palette.rim.color);
    rim.intensity = palette.rim.intensity;
    shadowMaterial.color.setHex(palette.shadow.color);
    shadowMaterial.opacity = palette.shadow.opacity;
  };
  applyTheme(worldLook[theme]);

  const reducedMotion =
    typeof matchMedia === "function"
      ? matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let elapsed = 0;

  const target = new THREE.Vector3();
  const ndc = new THREE.Vector3();
  const corners: THREE.Vector3[] = [];
  const glowTarget = new THREE.Vector3();

  const followCamera = (camera: THREE.PerspectiveCamera) => {
    backdrop.position.copy(camera.position);
    // 背景の光は、カメラから見て舞台の少し下の向きににじませる
    glowTarget.copy(stageCenter).y -= 0.8;
    backdropMaterial.uniforms.glowDirection.value
      .copy(glowTarget)
      .sub(camera.position)
      .normalize();
  };

  return {
    viewerSpot,
    centerSpot,
    partnerSpots: computePartnerSpots,

    frame(camera, layout) {
      const spots = spotsOf(layout);
      const direction =
        layout.kind === "center" ? singleCameraDirection : groupCameraDirection;
      corners.length = 0;
      const box = new THREE.Box3();
      for (const { position } of spots) {
        for (const dx of [-actorHalfWidth, actorHalfWidth]) {
          for (const dz of [-actorHalfDepth, actorHalfDepth]) {
            for (const y of [0, actorHeight]) {
              const corner = new THREE.Vector3(
                position.x + dx,
                y,
                position.z + dz,
              );
              corners.push(corner);
              box.expandByPoint(corner);
            }
          }
        }
      }
      box.getCenter(target);
      target.y = actorHeight * 0.48;

      camera.fov = cameraFov;
      camera.near = 0.1;
      camera.far = backdropRadius * 2;
      camera.updateProjectionMatrix();

      const fits = (distance: number) => {
        camera.position.copy(target).addScaledVector(direction, distance);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);
        return corners.every((corner) => {
          ndc.copy(corner).project(camera);
          return (
            ndc.z < 1 &&
            Math.abs(ndc.x) <= frameMargin &&
            Math.abs(ndc.y) <= frameMargin
          );
        });
      };
      // 収まる最短の距離を二分探索で探す。舞台の大きさが変わったときだけ呼ぶので、毎フレームの負担はない
      let near = 1;
      let far = 30;
      for (let i = 0; i < 24; i += 1) {
        const middle = (near + far) / 2;
        if (fits(middle)) far = middle;
        else near = middle;
      }
      fits(far);
      followCamera(camera);
      return target.clone();
    },

    followCamera,

    addBlobShadow(target, radius = 0.32) {
      const shadow = new THREE.Mesh(shadowGeometry, shadowMaterial);
      shadow.name = "blob-shadow";
      shadow.scale.set(radius * 2, 1, radius * 2);
      shadow.position.y = 0.006;
      shadow.renderOrder = 1;
      target.add(shadow);
      shadows.add(shadow);
      return shadow;
    },

    setTheme(next) {
      applyTheme(worldLook[next]);
    },

    update(deltaSeconds) {
      if (reducedMotion?.matches) return;
      elapsed += deltaSeconds;
      motesMaterial.uniforms.time.value = elapsed;
      innerOrbit.orbit.rotation.y += deltaSeconds * 0.05;
      outerOrbit.orbit.rotation.y -= deltaSeconds * 0.025;
    },

    dispose() {
      for (const shadow of shadows) shadow.removeFromParent();
      shadows.clear();
      shadowGeometry.dispose();
      shadowMaterial.dispose();
      shadowTexture.dispose();
      underGlowTexture.dispose();
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh || object instanceof THREE.Points))
          return;
        object.geometry.dispose();
        (object.material as THREE.Material).dispose();
      });
      root.removeFromParent();
    },
  };
}
