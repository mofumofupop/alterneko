import type { AvatarParts } from "@alterneko/contracts";
import { VRMUtils, type VRM } from "@pixiv/three-vrm";
import * as THREE from "three";
import { Actor } from "./actor.ts";
import { loadVrm } from "./loader.ts";

/** 一覧の行のアイコン (68px) を高解像度の画面でもぼけずに出せる大きさ */
const SIZE = 160;
const FOV_DEGREES = 20;
/** 目の高さに対する、写す範囲の高さの半分の比。耳の先からあごの下までが収まる */
const HALF_HEIGHT_PER_EYE_HEIGHT = 0.24;
/** 猫の耳が上に出るので、目より上を画の中心にする */
const CENTER_LIFT = 0.6;

/**
 * 証明写真のように、正面から顔のまわりを写すカメラの位置を決める。
 * 頭の大きさは体の大きさに比例するとみて、目の高さから写す範囲を決める。
 * 決まった数値の座標を使わないので、モデルが変わっても切り取りがずれにくい。
 */
const framePortrait = (camera: THREE.PerspectiveCamera, vrm: VRM) => {
  const head = vrm.humanoid.getRawBoneNode("head");
  if (!head) throw new Error("VRM に頭のボーンがありません");
  // VRMLookAt が目の位置を決めるときと同じく、頭のボーンからのずれで目の位置を出す
  const eye = head.localToWorld(
    vrm.lookAt?.offsetFromHeadBone.clone() ?? new THREE.Vector3(),
  );
  const halfHeight = eye.y * HALF_HEIGHT_PER_EYE_HEIGHT;
  const center = eye.clone().setY(eye.y + halfHeight * CENTER_LIFT);
  const distance =
    halfHeight / Math.tan(THREE.MathUtils.degToRad(FOV_DEGREES / 2));
  camera.position.set(center.x, center.y, center.z + distance);
  camera.lookAt(center);
  camera.updateMatrixWorld();
};

const drawPortrait = async (vrmUrl: URL, parts?: AvatarParts) => {
  const vrm = await loadVrm(vrmUrl, parts);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV_DEGREES, 1, 0.01, 10);
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.set(0.5, 1, 2);
  scene.add(camera, new THREE.HemisphereLight(0xffffff, 0xb0c4c8, 1.2), sun);
  const actor = new Actor("portrait");
  // 舞台と同じ静止の姿勢にし、目はカメラ (ご主人) に向ける
  actor.setVrm(vrm, camera);
  scene.add(actor.root);
  scene.updateMatrixWorld(true);
  framePortrait(camera, vrm);
  actor.update(0);

  // 1 回描いたら捨てるので、舞台の WebGL の文脈とあわせても同時に 2 つまでになる
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  });
  try {
    renderer.setSize(SIZE, SIZE, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.render(scene, camera);
    // blob: の URL はホストの CSP で拒まれることがある (#55) が、img-src の data: は MCP Apps の既定で許される
    return renderer.domElement.toDataURL("image/png");
  } finally {
    renderer.dispose();
    renderer.forceContextLoss();
    VRMUtils.deepDispose(vrm.scene);
  }
};

/**
 * 相手の猫のアイコンを描く関数を作る (#100)。背景は透明の PNG の data: URL で返し、背景の色は CSS でテーマに合わせる。
 * 同じ VRM と配色は 1 回だけ描き、結果の Promise を使い回す。描けなかったものは残さず、次に呼ばれたときに描き直す。
 *
 * @example
 * const portraitOf = createPortraits();
 * img.src = await portraitOf(new URL("https://example.com/cat.vrm"));
 */
export const createPortraits = () => {
  const portraits = new Map<string, Promise<string>>();
  return (vrmUrl: URL, parts?: AvatarParts) => {
    const key = JSON.stringify([vrmUrl.href, parts]);
    const cached = portraits.get(key);
    if (cached) return cached;
    const portrait = drawPortrait(vrmUrl, parts);
    portrait.catch(() => portraits.delete(key));
    portraits.set(key, portrait);
    return portrait;
  };
};
