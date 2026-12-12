import type { VRM } from "@pixiv/three-vrm";
import {
  VRMLookAtQuaternionProxy,
  createVRMAnimationClip,
  type VRMAnimation,
} from "@pixiv/three-vrm-animation";
import * as THREE from "three";
import type { MotionRole } from "../config.ts";

/** 繰り返す役割。ほかの役割は 1 回だけ再生して、終わったら idle に戻す */
const LOOPING: ReadonlySet<MotionRole> = new Set(["idle"]);
const FADE_SECONDS = 0.3;
const TRANSLUCENT_OPACITY = 0.45;

/** 腕を下ろした静止の姿勢。VRMA がないときに、T ポーズのまま立たせないため */
const applyRestPose = (vrm: VRM) => {
  // three-vrm は VRM 0.x も +Z 正面にそろえるが、正規化したボーンの軸は 0.x だけ左右が逆になる
  const side = vrm.meta.metaVersion === "0" ? -1 : 1;
  const set = (
    bone: Parameters<typeof vrm.humanoid.getNormalizedBoneNode>[0],
    z: number,
  ) => {
    const node = vrm.humanoid.getNormalizedBoneNode(bone);
    if (node) node.rotation.z = z * side;
  };
  set("leftUpperArm", -1.2);
  set("rightUpperArm", 1.2);
  set("leftLowerArm", -0.1);
  set("rightLowerArm", 0.1);
};

const toDepthMaskMaterial = (source: THREE.Material) => {
  const map =
    "map" in source && source.map instanceof THREE.Texture ? source.map : null;
  // 髪の先やまつ毛のような型抜きの板は、抜いた部分の深度を書くと奥の顔が消えるので、同じ形に抜く
  const cutout = map !== null && (source.alphaTest > 0 || source.transparent);
  return new THREE.MeshBasicMaterial({
    colorWrite: false,
    side: source.side,
    map: cutout ? map : null,
    alphaTest: cutout ? Math.max(source.alphaTest, 0.5) : 0,
  });
};

/**
 * 半透明の体で、体の内側や奥の腕が透けて重ならないよう、手前の面の深度だけを書く影。
 * 不透明のものを描いたあと (renderOrder 1)、半透明の体を描く前に描かれる。
 * 子にして同じ行列で動かし、ボーンと表情 (モーフ) も元のメッシュと共有する
 */
const createDepthMask = (mesh: THREE.Mesh) => {
  const material = Array.isArray(mesh.material)
    ? mesh.material.map(toDepthMaskMaterial)
    : toDepthMaskMaterial(mesh.material);
  const mask =
    mesh instanceof THREE.SkinnedMesh
      ? new THREE.SkinnedMesh(mesh.geometry, material)
      : new THREE.Mesh(mesh.geometry, material);
  if (mesh instanceof THREE.SkinnedMesh && mask instanceof THREE.SkinnedMesh) {
    mask.bind(mesh.skeleton, mesh.bindMatrix);
  }
  mask.morphTargetInfluences = mesh.morphTargetInfluences;
  mask.morphTargetDictionary = mesh.morphTargetDictionary;
  mask.frustumCulled = mesh.frustumCulled;
  mask.renderOrder = 1;
  return mask;
};

/** 舞台に立つ猫 1 体。VRM が読めないあいだと読めなかったときは、シルエットで立つ */
export class Actor {
  readonly root = new THREE.Group();
  private vrm: VRM | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private readonly actions = new Map<MotionRole, THREE.AnimationAction>();
  private current: THREE.AnimationAction | null = null;
  private silhouette: THREE.Mesh | null = null;

  /**
   * @param translucent 掲示板で読んだだけで会っていない猫なら true。出会った相手と見分けられるよう半透明で立たせる (ADR-033)
   */
  constructor(
    readonly label: string,
    private readonly translucent = false,
  ) {
    this.root.name = label;
    this.showSilhouette();
  }

  // VRM のマテリアルは体ごとに parse したものなので (loader.ts)、ほかの猫には影響しない
  private applyTranslucency(object: THREE.Object3D) {
    if (!this.translucent) return;
    const meshes: THREE.Mesh[] = [];
    object.traverse((child) => {
      if (child instanceof THREE.Mesh) meshes.push(child);
    });
    for (const mesh of meshes) {
      // 型抜きの判定は半透明にする前のマテリアルで行うので、先に作る
      mesh.add(createDepthMask(mesh));
      const materials: THREE.Material[] = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      for (const material of materials) {
        material.transparent = true;
        material.opacity = TRANSLUCENT_OPACITY;
        material.depthWrite = false;
      }
    }
  }

  get hasVrm() {
    return this.vrm !== null;
  }

  /** 中身の分からない猫の形。プリセットの色は ADR-004 で未決なので、いまは灰色にする */
  showSilhouette() {
    if (this.silhouette) return;
    const geometry = new THREE.CapsuleGeometry(0.22, 0.8, 4, 12);
    const material = new THREE.MeshLambertMaterial({ color: 0xb8b4c8 });
    this.silhouette = new THREE.Mesh(geometry, material);
    this.silhouette.position.y = 0.62;
    this.applyTranslucency(this.silhouette);
    this.root.add(this.silhouette);
  }

  setVrm(vrm: VRM, lookAtTarget: THREE.Object3D) {
    if (this.silhouette) {
      this.root.remove(this.silhouette);
      this.silhouette.geometry.dispose();
      (this.silhouette.material as THREE.Material).dispose();
      this.silhouette = null;
    }
    this.vrm = vrm;
    // ミキサーが元に戻すときの姿勢になるよう、クリップを当てる前に静止の姿勢にする
    applyRestPose(vrm);
    if (vrm.lookAt) {
      vrm.lookAt.target = lookAtTarget;
      // VRMA の視線のトラックを受けるためのもの。ないと createVRMAnimationClip が警告を出す
      const proxy = new VRMLookAtQuaternionProxy(vrm.lookAt);
      proxy.name = "lookAtQuaternionProxy";
      vrm.scene.add(proxy);
    }
    this.mixer = new THREE.AnimationMixer(vrm.scene);
    this.mixer.addEventListener("finished", ({ action }) => {
      if (action !== this.current) return;
      if (!this.play("idle")) {
        // idle がなければ、止めて静止の姿勢に戻す
        action.fadeOut(FADE_SECONDS);
        this.current = null;
      }
    });
    this.applyTranslucency(vrm.scene);
    this.root.add(vrm.scene);
  }

  addMotion(role: MotionRole, animation: VRMAnimation) {
    if (!this.vrm || !this.mixer) return;
    const clip = createVRMAnimationClip(animation, this.vrm);
    clip.name = role;
    const action = this.mixer.clipAction(clip);
    if (LOOPING.has(role)) {
      action.setLoop(THREE.LoopRepeat, Infinity);
    } else {
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = true;
    }
    this.actions.set(role, action);
  }

  hasMotion(role: MotionRole) {
    return this.actions.has(role);
  }

  /** 役割のモーションに切り替える。そのモーションがなければ何もせず false を返す */
  play(role: MotionRole): boolean {
    const next = this.actions.get(role);
    if (!next) return false;
    if (next === this.current && next.isRunning()) return true;
    next.reset().fadeIn(FADE_SECONDS).play();
    this.current?.fadeOut(FADE_SECONDS);
    this.current = next;
    return true;
  }

  /** モーションを止めて静止の姿勢に戻す (prefers-reduced-motion のとき) */
  stopMotion() {
    this.mixer?.stopAllAction();
    this.current = null;
  }

  update(delta: number) {
    this.mixer?.update(delta);
    this.vrm?.update(delta);
  }
}
