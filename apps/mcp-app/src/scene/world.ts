import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  createBlobShadowTexture,
  createCloudTexture,
  createGroundTexture,
} from "./world-textures.ts";
import { type WorldThemeId, worldThemes } from "./world-themes.ts";

/**
 * 猫を立たせる場所。position.y は床の高さ (0)。
 * yaw は、+Z を向いたモデル (VRM 1.0 の向き。VRM 0.x は VRMUtils.rotateVRM0 で回してから) を回す rotation.y。
 */
export type Spot = {
  readonly position: THREE.Vector3;
  readonly yaw: number;
};

export type WorldOptions = {
  theme?: WorldThemeId;
  /** 「ただいま」の手がかりの小物 (ドアとマット) を置くか。置くかは A 担当が見て決める */
  props?: boolean;
};

export type World = {
  readonly theme: WorldThemeId;
  /** 本人の猫の場所。手前に立ち、カメラ (ご主人) のほうを向く */
  readonly viewerSpot: Spot;
  /** 相手の猫の場所。奥に並ぶ。count は 0〜5 に丸める */
  partnerSpots(count: number): Spot[];
  /**
   * カメラの位置と画角を決める。舞台の幅が変わったら (camera.aspect を変えたあとに) 呼び直す。
   * 本人の猫と、相手の猫 partnerCount 体が切れずに収まる距離まで下がる。
   */
  frame(camera: THREE.PerspectiveCamera, partnerCount: number): void;
  /** 足元の丸い影を target の子として足す。target の原点が床に立つ位置であること */
  addBlobShadow(target: THREE.Object3D, radius?: number): THREE.Mesh;
  /** 雲などの動くもの。prefers-reduced-motion のときは動かさない */
  update(deltaSeconds: number): void;
  dispose(): void;
};

/** 猫 1 体が収まる箱の大きさ。耳と、手を振ったときの腕の分を含めて少し大きめに取る */
const actorHalfWidth = 0.4;
const actorHeight = 1.6;
const actorHalfDepth = 0.3;

/** カメラが猫を見る向き (注視点からカメラへの向き)。わずかに右上から、ほぼ目の高さで見る */
const cameraDirection = new THREE.Vector3(0.1, 0.09, 1).normalize();
const cameraFov = 30;
/** 画面の端からこの割合の内側に収める */
const frameMargin = 0.9;

const groundRadius = 16;
const skyRadius = 40;

const viewerSpot: Spot = { position: new THREE.Vector3(-0.3, 0, 0.6), yaw: 0 };

/** 相手の猫が向く先。ご主人 (カメラ) のあたり */
const partnerFacingTarget = new THREE.Vector3(0, 0, 8);

// 相手の猫が 2〜5 体のときの並べ方は未決 (#51)。いまは奥に浅い弧で並べる仮の案
function computePartnerSpots(count: number): Spot[] {
  const n = Math.max(0, Math.min(5, Math.floor(count)));
  if (n === 0) return [];
  if (n === 1) return [spotFacingFront(new THREE.Vector3(0.55, 0, -1.5))];
  const halfSpread = Math.min(1.6, 0.55 * (n - 1));
  return Array.from({ length: n }, (_, i) => {
    const t = i / (n - 1);
    const x = THREE.MathUtils.lerp(-halfSpread, halfSpread, t) + 0.2;
    // 真ん中ほど少し奥に下げて弧にする
    const z = -1.5 - 0.35 * Math.sin(Math.PI * t);
    return spotFacingFront(new THREE.Vector3(x, 0, z));
  });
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

function createSky(theme: (typeof worldThemes)[WorldThemeId]) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      zenith: { value: new THREE.Color(theme.sky.zenith) },
      horizon: { value: new THREE.Color(theme.sky.horizon) },
      exponent: { value: theme.sky.exponent },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPosition;
      void main() {
        vec4 worldPosition = modelMatrix * vec4(position, 1.0);
        vWorldPosition = worldPosition.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    // 地平線より下は霧と同じ色にして、床の端を背景に溶かす
    fragmentShader: /* glsl */ `
      uniform vec3 zenith;
      uniform vec3 horizon;
      uniform float exponent;
      varying vec3 vWorldPosition;
      void main() {
        float height = normalize(vWorldPosition - cameraPosition).y;
        float t = pow(clamp(height, 0.0, 1.0), exponent);
        gl_FragColor = vec4(mix(horizon, zenith, t), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(skyRadius, 24, 12),
    material,
  );
  sky.name = "world-sky";
  sky.renderOrder = -1;
  // カメラに付いて回るので、視錐台で外さない
  sky.frustumCulled = false;
  return sky;
}

function createGround(theme: (typeof worldThemes)[WorldThemeId]) {
  const texture = createGroundTexture(theme.ground.pattern);
  // 1 枚の模様がおよそ 1.2m 四方になるように敷く
  const repeat = (groundRadius * 2) / 1.2;
  texture.repeat.set(repeat, repeat);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(groundRadius, 48),
    new THREE.MeshLambertMaterial({ color: theme.ground.color, map: texture }),
  );
  ground.name = "world-ground";
  ground.rotation.x = -Math.PI / 2;
  return ground;
}

/** 遠くの雲。すべての雲を 1 つのジオメトリにまとめ、ドローコールを 1 にする */
function createClouds(color: number) {
  const random = (() => {
    let state = 3;
    return () => {
      state = (state * 1664525 + 1013904223) >>> 0;
      return state / 0x100000000;
    };
  })();
  const pieces: THREE.BufferGeometry[] = [];
  const count = 9;
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + random() * 0.4;
    const distance = 26 + random() * 6;
    const width = 7 + random() * 6;
    const piece = new THREE.PlaneGeometry(width, width * 0.375);
    // 原点のほうを向け、地平線の少し上に置く
    piece.lookAt(new THREE.Vector3(-Math.sin(angle), 0, -Math.cos(angle)));
    piece.translate(
      Math.sin(angle) * distance,
      2.2 + random() * 3,
      Math.cos(angle) * distance,
    );
    pieces.push(piece);
  }
  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  const clouds = new THREE.Mesh(
    geometry,
    new THREE.MeshBasicMaterial({
      color,
      map: createCloudTexture(),
      transparent: true,
      depthWrite: false,
      fog: false,
    }),
  );
  clouds.name = "world-clouds";
  return clouds;
}

/** 「ただいま」の手がかり。奥のドアと、本人の猫の足元のマット。1 つのジオメトリにまとめる */
function createProps() {
  const pieces: THREE.BufferGeometry[] = [];
  const add = (
    geometry: THREE.BufferGeometry,
    color: number,
    transform: (geometry: THREE.BufferGeometry) => void,
  ) => {
    transform(geometry);
    const linear = new THREE.Color(color);
    const colors = new Float32Array(geometry.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) {
      colors[i] = linear.r;
      colors[i + 1] = linear.g;
      colors[i + 2] = linear.b;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    pieces.push(geometry);
  };

  const door = new THREE.Matrix4().compose(
    new THREE.Vector3(-2.4, 0, -3.3),
    new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.45),
    new THREE.Vector3(1, 1, 1),
  );
  const inDoor =
    (x: number, y: number, z: number) => (g: THREE.BufferGeometry) =>
      g.translate(x, y, z).applyMatrix4(door);
  const frameColor = 0xf3ede4;
  add(new THREE.BoxGeometry(0.1, 2.2, 0.14), frameColor, inDoor(-0.5, 1.1, 0));
  add(new THREE.BoxGeometry(0.1, 2.2, 0.14), frameColor, inDoor(0.5, 1.1, 0));
  add(new THREE.BoxGeometry(1.1, 0.1, 0.14), frameColor, inDoor(0, 2.15, 0));
  add(new THREE.BoxGeometry(0.9, 2.1, 0.06), 0x9a6b4f, inDoor(0, 1.05, -0.02));
  add(
    new THREE.BoxGeometry(0.06, 0.06, 0.06),
    0xd9b46a,
    inDoor(0.33, 1.0, 0.04),
  );

  // マットは影より下に置き、足が埋まって見えないよう厚みを持たせない
  add(new THREE.PlaneGeometry(1.0, 0.6), 0xb9a99c, (g) =>
    g
      .rotateX(-Math.PI / 2)
      .translate(viewerSpot.position.x, 0.003, viewerSpot.position.z + 0.05),
  );

  const geometry = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  const props = new THREE.Mesh(
    geometry,
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  props.name = "world-props";
  return props;
}

/**
 * 猫を立たせるワールドを scene に組み立てる。地面、空、霧、光、足元の影 (と、任意で小物) を持つ。
 * 外部のファイルは読まず、コードと canvas だけで作る。猫の表示とは別に差し替えられるよう、
 * 猫の場所とカメラの決め方はこのモジュールが持ち、舞台はそれを読む。
 */
export function createWorld(
  scene: THREE.Scene,
  options: WorldOptions = {},
): World {
  const themeId = options.theme ?? "day";
  const theme = worldThemes[themeId];
  const root = new THREE.Group();
  root.name = "world";

  const sky = createSky(theme);
  root.add(sky);
  root.add(createGround(theme));

  const hemisphere = new THREE.HemisphereLight(
    theme.hemisphere.sky,
    theme.hemisphere.ground,
    theme.hemisphere.intensity,
  );
  root.add(hemisphere);
  const sun = new THREE.DirectionalLight(theme.sun.color, theme.sun.intensity);
  sun.position.fromArray(theme.sun.direction);
  root.add(sun);

  const clouds = theme.clouds === null ? null : createClouds(theme.clouds);
  if (clouds) root.add(clouds);
  if (options.props) root.add(createProps());

  const previousFog = scene.fog;
  const fog = new THREE.Fog(theme.sky.horizon, theme.fog.near, theme.fog.far);
  scene.fog = fog;
  scene.add(root);

  const shadowTexture = createBlobShadowTexture();
  const shadowGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const shadowMaterial = new THREE.MeshBasicMaterial({
    color: 0x000000,
    alphaMap: shadowTexture,
    transparent: true,
    opacity: theme.shadowOpacity,
    depthWrite: false,
    // 床との Z ファイティングを避ける
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const shadows = new Set<THREE.Mesh>();

  const reducedMotion =
    typeof matchMedia === "function"
      ? matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  const target = new THREE.Vector3();
  const ndc = new THREE.Vector3();
  const corners: THREE.Vector3[] = [];

  return {
    theme: themeId,
    viewerSpot,
    partnerSpots: computePartnerSpots,

    frame(camera, partnerCount) {
      const spots = [viewerSpot, ...computePartnerSpots(partnerCount)];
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
      camera.far = skyRadius * 2;
      camera.updateProjectionMatrix();

      const fits = (distance: number) => {
        camera.position.copy(target).addScaledVector(cameraDirection, distance);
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

      sky.position.copy(camera.position);
      // 霧は本人の猫からの距離で決める。カメラが下がっても、手前の猫は霧に包まれない
      const viewerDistance = camera.position.distanceTo(viewerSpot.position);
      fog.near = viewerDistance + theme.fog.near;
      fog.far = viewerDistance + theme.fog.far;
    },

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

    update(deltaSeconds) {
      if (!clouds || reducedMotion?.matches) return;
      clouds.rotation.y += deltaSeconds * 0.006;
    },

    dispose() {
      for (const shadow of shadows) shadow.removeFromParent();
      shadows.clear();
      shadowGeometry.dispose();
      shadowMaterial.dispose();
      shadowTexture.dispose();
      root.traverse((object) => {
        if (!(object instanceof THREE.Mesh)) return;
        object.geometry.dispose();
        const material = object.material as THREE.Material & {
          map?: THREE.Texture | null;
        };
        material.map?.dispose();
        material.dispose();
      });
      root.removeFromParent();
      if (scene.fog === fog) scene.fog = previousFog;
    },
  };
}
