import * as THREE from "three";
import type { VRM, VRMHumanBoneName } from "@pixiv/three-vrm";
import type { Appearance } from "./appearance.ts";

/** 象徴的なしぐさ。会話の再生ではなく「ただいま」の演出 (docs/task-force-A/handoff-2026-12-10.md) */
export type Gesture = "wave" | "bow";

const GESTURE_SECONDS: Record<Gesture, number> = { wave: 2.2, bow: 1.4 };
const TURN_RATE = 5;
const MOVE_RATE = 4;
const BLINK_SECONDS = 0.14;

/**
 * 舞台に立つ猫 1 体。VRM が読めたときは VRM を、読めなかったときはシルエットを持つ。
 * 位置と向きは root に持たせる (rotateVRM0 が vrm.scene の回転を使うため)。
 */
export class Actor {
  readonly root = new THREE.Group();
  /** クリックで選ぶための当たり判定。見えない円柱 */
  readonly hitTarget: THREE.Mesh;
  /** 視線の先。null なら正面を見る */
  lookTarget: THREE.Object3D | null = null;
  private vrm: VRM | undefined;
  private silhouette: THREE.Group | undefined;
  private targetYaw = 0;
  private targetPosition: THREE.Vector3 | undefined;
  private gesture: { kind: Gesture; elapsed: number } | undefined;
  private time = Math.random() * 10;
  private nextBlinkAt = 1 + Math.random() * 3;
  private readonly lookProxy = new THREE.Object3D();

  constructor(
    readonly appearance: Appearance,
    private readonly reducedMotion: boolean,
  ) {
    this.hitTarget = new THREE.Mesh(
      new THREE.CylinderGeometry(0.35, 0.35, 1.5, 8),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.hitTarget.position.y = 0.75;
    this.root.add(this.hitTarget);
  }

  setVrm(vrm: VRM) {
    this.silhouette?.removeFromParent();
    this.vrm = vrm;
    this.root.add(vrm.scene);
    if (vrm.lookAt) vrm.lookAt.target = this.lookProxy;
  }

  /** VRM が読めないときの代わり。プリセットの色の簡単な形で、文章には影響しない */
  showSilhouette() {
    if (this.vrm || this.silhouette) return;
    const material = new THREE.MeshToonMaterial({
      color: this.appearance.furColor ?? 0xb8b8b8,
    });
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.2, 0.7, 4, 12),
      material,
    );
    body.position.y = 0.6;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 16, 12),
      material,
    );
    head.position.y = 1.25;
    group.add(body, head);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(
        new THREE.ConeGeometry(0.07, 0.15, 8),
        material,
      );
      ear.position.set(side * 0.11, 1.45, 0);
      ear.rotation.z = -side * 0.3;
      group.add(ear);
    }
    this.silhouette = group;
    this.root.add(group);
  }

  get hasVrm() {
    return this.vrm !== undefined;
  }

  /** 体を向ける先の地面の点。向きはなめらかに変わる (reduced motion のときはすぐ変わる) */
  faceToward(point: THREE.Vector3) {
    const dx = point.x - this.root.position.x;
    const dz = point.z - this.root.position.z;
    this.targetYaw = Math.atan2(dx, dz);
    if (this.reducedMotion) this.root.rotation.y = this.targetYaw;
  }

  /** 地面の点まで滑らかに動く (reduced motion のときはすぐ動く) */
  moveTo(point: THREE.Vector3) {
    this.targetPosition = point.clone();
    if (this.reducedMotion) this.root.position.copy(point);
  }

  play(kind: Gesture) {
    if (this.reducedMotion) return;
    this.gesture = { kind, elapsed: 0 };
  }

  update(deltaSeconds: number) {
    this.time += deltaSeconds;
    if (this.targetPosition) {
      this.root.position.lerp(
        this.targetPosition,
        Math.min(1, MOVE_RATE * deltaSeconds),
      );
    }
    this.root.rotation.y = lerpAngle(
      this.root.rotation.y,
      this.targetYaw,
      Math.min(1, TURN_RATE * deltaSeconds),
    );
    if (this.gesture) {
      this.gesture.elapsed += deltaSeconds;
      if (this.gesture.elapsed > GESTURE_SECONDS[this.gesture.kind]) {
        this.gesture = undefined;
      }
    }
    if (!this.vrm) return;
    this.pose();
    this.blink();
    if (this.lookTarget) {
      this.lookTarget.getWorldPosition(this.lookProxy.position);
    } else {
      // 正面の少し先を見る
      this.root.localToWorld(this.lookProxy.position.set(0, 1.3, 2));
    }
    this.vrm.update(deltaSeconds);
  }

  /** 正規化したボーンに毎フレーム姿勢を書く。基本の姿勢 + 呼吸 + しぐさ */
  private pose() {
    const bone = (name: VRMHumanBoneName) =>
      this.vrm?.humanoid.getNormalizedBoneNode(name);
    const breath = Math.sin(this.time * 1.6) * 0.02;
    const setRotation = (
      name: VRMHumanBoneName,
      x: number,
      y: number,
      z: number,
    ) => bone(name)?.rotation.set(x, y, z);

    // T ポーズから腕を下ろす
    setRotation("leftUpperArm", 0, 0, -1.2);
    setRotation("rightUpperArm", 0, 0, 1.2);
    setRotation("leftLowerArm", 0, 0, -0.15);
    setRotation("rightLowerArm", 0, 0, 0.15);
    setRotation("spine", breath, 0, 0);
    setRotation("chest", breath * 0.5, 0, 0);
    setRotation("neck", 0, 0, 0);

    if (!this.gesture) return;
    const { kind, elapsed } = this.gesture;
    const weight = envelope(elapsed / GESTURE_SECONDS[kind]);
    if (kind === "wave") {
      // 右手を上げて、前腕を左右に振る
      const swing = Math.sin(elapsed * 9) * 0.35;
      setRotation("rightUpperArm", 0, 0, mix(1.2, -1.05, weight));
      setRotation(
        "rightLowerArm",
        0,
        mix(0, -0.4, weight),
        mix(0.15, -0.5 + swing, weight),
      );
      setRotation("neck", 0, 0, -0.08 * weight);
    } else {
      // 小さな会釈。背骨と首を前に倒す
      setRotation("spine", breath + 0.28 * weight, 0, 0);
      setRotation("neck", 0.22 * weight, 0, 0);
    }
  }

  private blink() {
    const expressions = this.vrm?.expressionManager;
    if (!expressions) return;
    const sinceBlink = this.time - this.nextBlinkAt;
    if (sinceBlink < 0) {
      expressions.setValue("blink", 0);
      return;
    }
    if (sinceBlink > BLINK_SECONDS) {
      this.nextBlinkAt = this.time + 2 + Math.random() * 3;
      expressions.setValue("blink", 0);
      return;
    }
    expressions.setValue(
      "blink",
      Math.sin((sinceBlink / BLINK_SECONDS) * Math.PI),
    );
  }

  /** 顔のあたりの点。ほかの猫がこちらを見るときに使う */
  readonly headAnchor = (() => {
    const anchor = new THREE.Object3D();
    anchor.position.y = 1.3;
    this.root.add(anchor);
    return anchor;
  })();
}

const lerpAngle = (from: number, to: number, t: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t;

const mix = (from: number, to: number, t: number) => from + (to - from) * t;

/** 0→1→0 のなめらかな山。しぐさの入りと抜け */
const envelope = (progress: number) => {
  const p = Math.min(1, Math.max(0, progress));
  const rise = Math.min(1, p / 0.25);
  const fall = Math.min(1, (1 - p) / 0.25);
  const t = Math.min(rise, fall);
  return t * t * (3 - 2 * t);
};
