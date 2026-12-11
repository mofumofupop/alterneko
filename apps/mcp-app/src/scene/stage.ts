import * as THREE from "three";
import { createWorld, type World } from "./world.ts";
import type { WorldTheme } from "./world-look.ts";

export type Stage = {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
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
 * 3D の舞台を container に作る。カメラは固定し、自由には回せない (handoff の案)。
 * カメラの位置と画角はワールドが、本人の猫と相手の猫 partnerCount 体が収まるように決める。
 * 舞台が画面の外にあるか、タブが隠れているあいだは描画を止める。
 */
export const createStage = (
  container: HTMLElement,
  partnerCount: number,
  theme: WorldTheme,
): Stage => {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera();
  // 猫の視線の先。カメラ (ご主人) を見る
  scene.add(camera);

  const world = createWorld(scene, theme);

  const resize = () => {
    const { clientWidth: width, clientHeight: height } = container;
    if (width === 0 || height === 0) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // 幅が狭いときは、ワールドがカメラを下げて猫が切れないようにする
    world.frame(camera, partnerCount);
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
    world,
    onFrame: (callback) => callbacks.push(callback),
    dispose: () => {
      cancelAnimationFrame(frame);
      frame = 0;
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("visibilitychange", updateRunning);
      world.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
};
