// ワールドを確かめるための開発用のページ (#51)。本番の App (main.ts) からは読まない。
// クエリ: theme=day|evening|indoor、partners=0〜5、props=1、width=舞台の幅、
// vrm=VRM の URL (例: /.local/sample-vrm1.vrm。コミットしないローカルのサンプルを指す)
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";
import { createWorld, type Spot } from "./world.ts";
import { isWorldThemeId, worldThemes } from "./world-themes.ts";

const params = new URLSearchParams(location.search);
const themeParam = params.get("theme") ?? "day";
const themeId = isWorldThemeId(themeParam) ? themeParam : "day";
const partnerCount = Math.max(
  0,
  Math.min(5, Number(params.get("partners") ?? 1)),
);
const withProps = params.get("props") === "1";
const stageWidth = Number(params.get("width") ?? 720);
const vrmUrl = params.get("vrm");

function element<T extends HTMLElement>(id: string) {
  const found = document.getElementById(id);
  if (!found) throw new Error(`#${id} がありません`);
  return found as T;
}

const stage = element<HTMLDivElement>("stage");
const stats = element<HTMLDivElement>("stats");
stage.style.width = `${stageWidth}px`;

function setupControls() {
  const themeSelect = element<HTMLSelectElement>("theme");
  for (const [id, theme] of Object.entries(worldThemes)) {
    themeSelect.add(new Option(theme.label, id, false, id === themeId));
  }
  const partnersInput = element<HTMLInputElement>("partners");
  partnersInput.value = String(partnerCount);
  const propsInput = element<HTMLInputElement>("props");
  propsInput.checked = withProps;
  const widthInput = element<HTMLInputElement>("width");
  widthInput.value = String(stageWidth);
  widthInput.addEventListener("input", () => {
    stage.style.width = `${widthInput.value}px`;
  });
  const reload = () => {
    const next = new URLSearchParams(params);
    next.set("theme", themeSelect.value);
    next.set("partners", partnersInput.value);
    next.set("props", propsInput.checked ? "1" : "0");
    next.set("width", widthInput.value);
    location.search = next.toString();
  };
  themeSelect.addEventListener("change", reload);
  partnersInput.addEventListener("change", reload);
  propsInput.addEventListener("change", reload);
  widthInput.addEventListener("change", reload);
}

/** VRM がないときの代わりの人形。足の裏が原点に来る */
function createPlaceholder(color: number) {
  const body = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.2, 1.05, 4, 12),
    new THREE.MeshToonMaterial({ color }),
  );
  body.position.y = 0.2 + 1.05 / 2;
  const root = new THREE.Group();
  root.add(body);
  return root;
}

async function loadVrms(url: string, count: number) {
  const response = await fetch(url);
  if (!response.ok)
    throw new Error(`VRM を取得できませんでした: ${response.status}`);
  const buffer = await response.arrayBuffer();
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const vrms: VRM[] = [];
  // 同じ VRM を 1 回だけ取得し、体ごとに parse する (#46 と同じ方針)
  for (let i = 0; i < count; i += 1) {
    const gltf = await loader.parseAsync(buffer, "");
    const vrm = gltf.userData.vrm as VRM;
    VRMUtils.rotateVRM0(vrm);
    // T ポーズのままにせず、腕を下ろす
    const humanoid = vrm.humanoid;
    const left = humanoid.getNormalizedBoneNode("leftUpperArm");
    const right = humanoid.getNormalizedBoneNode("rightUpperArm");
    if (left) left.rotation.z = -1.25;
    if (right) right.rotation.z = 1.25;
    vrm.update(0);
    vrms.push(vrm);
  }
  return vrms;
}

/** 体の一番低い点の高さ。0 に近ければ、足が床に埋まっても浮いてもいない */
function lowestPoint(object: THREE.Object3D) {
  object.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(object, true).min.y;
}

async function main() {
  setupControls();
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true });
  } catch {
    // WebGL が使えないときは、#46 と同じく文章だけにする
    stage.textContent = "このブラウザでは 3D を表示できません。";
    return;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  stage.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  const world = createWorld(scene, { theme: themeId, props: withProps });
  const spots: Spot[] = [world.viewerSpot, ...world.partnerSpots(partnerCount)];

  const actors: THREE.Object3D[] = [];
  const feetHeights: number[] = [];
  const vrms = vrmUrl ? await loadVrms(vrmUrl, spots.length) : [];
  spots.forEach((spot, index) => {
    const actor =
      vrms[index]?.scene ??
      createPlaceholder(index === 0 ? 0xf2a7b8 : 0x9fc3e8);
    actor.position.copy(spot.position);
    actor.rotation.y = spot.yaw;
    // 影を足す前に測る (影の板を足の高さに数えない)
    feetHeights.push(lowestPoint(actor));
    world.addBlobShadow(actor);
    scene.add(actor);
    actors.push(actor);
  });

  const fit = () => {
    const { clientWidth: width, clientHeight: height } = stage;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height);
    camera.aspect = width / height;
    world.frame(camera, partnerCount);
  };
  new ResizeObserver(fit).observe(stage);
  fit();

  const feet = feetHeights.map((height) => height.toFixed(3)).join(", ");
  const timer = new THREE.Timer();
  let elapsed = 0;
  let frames = 0;
  renderer.setAnimationLoop(() => {
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.1);
    world.update(delta);
    for (const vrm of vrms) vrm.update(delta);
    elapsed += delta;
    frames += 1;
    if (elapsed < 0.5) {
      renderer.render(scene, camera);
      return;
    }
    // 0.5 秒ごとに、ワールドだけのときの数字も測る
    for (const actor of actors) actor.visible = false;
    renderer.render(scene, camera);
    const worldOnly = { ...renderer.info.render };
    for (const actor of actors) actor.visible = true;
    renderer.render(scene, camera);
    const { render, memory } = renderer.info;
    stats.textContent = [
      `fps ${(frames / elapsed).toFixed(0)}`,
      `ドローコール: ワールドだけ ${worldOnly.calls} / 猫を含めて ${render.calls}`,
      `三角形: ワールドだけ ${worldOnly.triangles} / 猫を含めて ${render.triangles}`,
      `テクスチャ ${memory.textures}、ジオメトリ ${memory.geometries}`,
      `足のいちばん低い点の高さ (m): ${feet}`,
      `カメラ (${camera.position
        .toArray()
        .map((v) => v.toFixed(2))
        .join(", ")}) 画角 ${camera.fov}`,
    ].join("\n");
    elapsed = 0;
    frames = 0;
  });
}

main().catch((error: unknown) => {
  stats.textContent = `読み込みに失敗しました: ${String(error)}`;
});
