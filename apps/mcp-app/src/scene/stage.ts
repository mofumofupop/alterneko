import * as THREE from "three";
import { createWorld, type StageLayout, type World } from "./world.ts";
import type { WorldTheme } from "./world-look.ts";
import { createViewpoint } from "./viewpoint.ts";

/** 猫の視線が、ワールドが決めた視点からカメラのほうへ寄る割合 */
const gazeFollowRatio = 0.2;

export type Stage = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** 猫の視線の先。ワールドが決めた視点から、ご主人が動かしたカメラのほうへ少しだけ寄る */
  gaze: THREE.Object3D;
  /** 舞台と背景、猫の立つ場所、カメラの決め方を持つワールド */
  world: World;
  /** 毎フレーム呼ぶ処理を足す */
  onFrame: (callback: (delta: number) => void) => void;
  dispose: () => void;
};

/** WebGL が使えるか。使えなければ舞台を出さず、文章だけにする */
export const canUseWebGL = () => {
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2") ?? canvas.getContext("webgl"));
  } catch {
    return false;
  }
};

/**
 * 3D の舞台を container に作る。カメラの位置と画角はワールドが、layout の猫がすべて収まるように決める。
 * ご主人はカメラをドラッグで回し、ホイールとピンチで寄せたり引いたりし、ダブルクリックでワールドが決めた視点に戻せる。
 * 舞台が画面の外にあるか、タブが隠れているあいだは描画を止める。
 */
export const createStage = (
  container: HTMLElement,
  layout: StageLayout,
  theme: WorldTheme,
): Stage => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  scene.add(camera);
  const gaze = new THREE.Object3D();
  scene.add(gaze);

  const world = createWorld(scene, theme);
  const reducedMotion =
    typeof matchMedia === "function"
      ? matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  const viewpoint = createViewpoint(renderer.domElement, camera, reducedMotion);

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // 幅が狭いときは、ワールドがカメラを下げて猫が切れないようにする
    viewpoint.reframe(() => world.frame(camera, layout));
  };
  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  const callbacks: ((delta: number) => void)[] = [];
  const timer = new THREE.Timer();
  let onScreen = true;
  let frame = 0;

  const tick = (time: number) => {
    frame = requestAnimationFrame(tick);
    timer.update(time);
    // 止まっていたあいだの時間を一度に進めない
    const delta = Math.min(timer.getDelta(), 0.1);
    viewpoint.update(delta);
    gaze.position.lerpVectors(viewpoint.home, camera.position, gazeFollowRatio);
    world.followCamera(camera);
    world.update(delta);
    for (const callback of callbacks) callback(delta);
    renderer.render(scene, camera);
  };
  const updateRunning = () => {
    const shouldRun = onScreen && !document.hidden;
    if (shouldRun && frame === 0) {
      timer.reset();
      frame = requestAnimationFrame(tick);
    } else if (!shouldRun && frame !== 0) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };
  const intersectionObserver = new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? true;
    updateRunning();
  });
  intersectionObserver.observe(container);
  document.addEventListener("visibilitychange", updateRunning);
  updateRunning();

  return {
    scene,
    camera,
    gaze,
    world,
    onFrame: (callback) => callbacks.push(callback),
    dispose: () => {
      cancelAnimationFrame(frame);
      frame = 0;
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("visibilitychange", updateRunning);
      viewpoint.dispose();
      world.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
};
