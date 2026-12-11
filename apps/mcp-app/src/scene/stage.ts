import * as THREE from "three";
import {
  createPlaceholderWorld,
  type StageWorld,
} from "./placeholder-world.ts";

export type Stage = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: StageWorld;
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
 * 3D の舞台を container に作る。カメラは固定し、自由には回せない (handoff の案)。
 * 舞台が画面の外にあるか、タブが隠れているあいだは描画を止める。
 */
export const createStage = (container: HTMLElement): Stage => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0, 1.2, 5.4);
  camera.lookAt(0, 0.8, 0);
  // 猫の視線の先。カメラ (ご主人) を見る
  scene.add(camera);

  const world = createPlaceholderWorld(scene);

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // 幅が狭いときは引いて、2 体が切れずに収まるようにする
    camera.fov = camera.aspect < 1.2 ? 40 : 30;
    camera.updateProjectionMatrix();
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
    world,
    onFrame: (callback) => callbacks.push(callback),
    dispose: () => {
      cancelAnimationFrame(frame);
      frame = 0;
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("visibilitychange", updateRunning);
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
};
