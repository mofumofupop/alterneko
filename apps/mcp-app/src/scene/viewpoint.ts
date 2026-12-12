import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

/** 戻る先の視点から、左右に回せる角度 */
const azimuthRange = THREE.MathUtils.degToRad(70);
/** 真上から測った角度。真上と、舞台の床より下からは見せない */
const minPolarAngle = THREE.MathUtils.degToRad(45);
const maxPolarAngle = THREE.MathUtils.degToRad(88);
/** 戻る先の視点の距離に対する、寄れる距離と引ける距離の割合 */
const minDistanceRatio = 0.5;
const maxDistanceRatio = 1.6;
/** 戻る先の視点へ戻る速さ。1 秒で残りの距離が e^-8 になる */
const returnRate = 8;

export type Viewpoint = {
  /** ダブルクリックで戻る先の、カメラの位置 */
  readonly home: THREE.Vector3;
  /**
   * placeHome でカメラを置き直し、その位置をダブルクリックで戻る先にする。placeHome はカメラが回る中心を返す。
   * ご主人が視点を動かしていたら、戻る先からのずれ (向きと距離の比) を保ったまま置き直す
   */
  reframe(placeHome: () => THREE.Vector3): void;
  /** 毎フレーム呼ぶ。ドラッグの慣性と、戻る先への移動を進める */
  update(deltaSeconds: number): void;
  dispose(): void;
};

/**
 * 舞台のカメラを、ご主人がドラッグ (タッチでは 1 本指) で回し、ホイールとピンチで寄せたり引いたりできるようにする。
 * ダブルクリック (ダブルタップ) で戻る先の視点に戻る。
 * 舞台の上のホイールとスワイプはカメラが受けるので、そこではチャットがスクロールしない。
 */
export const createViewpoint = (
  element: HTMLElement,
  camera: THREE.PerspectiveCamera,
  reducedMotion: MediaQueryList | null,
): Viewpoint => {
  const controls = new OrbitControls(camera, element);
  // 手を離したあとの慣性は、動きを減らす設定のときは付けない
  controls.enableDamping = !reducedMotion?.matches;
  controls.enablePan = false;
  controls.rotateSpeed = 0.5;
  controls.minPolarAngle = minPolarAngle;
  controls.maxPolarAngle = maxPolarAngle;
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
  controls.cursorStyle = "grab";

  const home = new THREE.Vector3();
  let hasHome = false;
  let returning = false;
  const homeView = new THREE.Spherical();
  const currentView = new THREE.Spherical();
  const offset = new THREE.Vector3();

  const returnHome = () => {
    returning = true;
  };
  const stopReturning = () => {
    returning = false;
  };
  element.addEventListener("dblclick", returnHome);
  controls.addEventListener("start", stopReturning);

  return {
    home,

    reframe(placeHome) {
      // placeHome がカメラの位置を上書きするので、その前にずれを測っておく
      if (hasHome) {
        homeView.setFromVector3(offset.copy(home).sub(controls.target));
        currentView.setFromVector3(
          offset.copy(camera.position).sub(controls.target),
        );
      }
      const target = placeHome();
      home.copy(camera.position);
      controls.target.copy(target);
      const distance = home.distanceTo(target);
      controls.minDistance = distance * minDistanceRatio;
      controls.maxDistance = distance * maxDistanceRatio;
      const azimuth = Math.atan2(home.x - target.x, home.z - target.z);
      controls.minAzimuthAngle = azimuth - azimuthRange;
      controls.maxAzimuthAngle = azimuth + azimuthRange;
      if (hasHome) {
        const view = new THREE.Spherical().setFromVector3(
          offset.copy(home).sub(target),
        );
        view.radius *= currentView.radius / homeView.radius;
        view.phi += currentView.phi - homeView.phi;
        view.theta += currentView.theta - homeView.theta;
        camera.position.setFromSpherical(view).add(target);
      }
      hasHome = true;
      controls.update();
    },

    update(deltaSeconds) {
      if (returning) {
        if (reducedMotion?.matches) camera.position.copy(home);
        else
          camera.position.lerp(home, 1 - Math.exp(-returnRate * deltaSeconds));
        if (camera.position.distanceToSquared(home) < 1e-6) {
          camera.position.copy(home);
          returning = false;
        }
      }
      controls.update(deltaSeconds);
    },

    dispose() {
      element.removeEventListener("dblclick", returnHome);
      controls.removeEventListener("start", stopReturning);
      controls.dispose();
    },
  };
};
