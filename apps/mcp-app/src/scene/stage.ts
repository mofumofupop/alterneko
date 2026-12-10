import * as THREE from "three";
import type { Actor } from "../avatar/actor.ts";

export type FrameStats = {
  fps: number;
  calls: number;
  triangles: number;
  textures: number;
  geometries: number;
  running: boolean;
};

/**
 * 3D の舞台。カメラは本人の猫の少し後ろに固定し、チャットのスクロールとぶつからないよう自由には回さない。
 * 画面に出ていて、タブが見えているあいだだけ描画する。
 */
export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(32, 2, 0.1, 50);
  /** カメラの位置にある目印。猫がご主人 (画面のこちら側) を見るときの先 */
  readonly viewerAnchor = new THREE.Object3D();
  onPick: ((actor: Actor) => void) | undefined;
  onStats: ((stats: FrameStats) => void) | undefined;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly actors: Actor[] = [];
  private readonly timer = new THREE.Timer();
  private isIntersecting = true;
  private running = false;
  private frames = 0;
  private statsElapsed = 0;

  constructor(private readonly canvas: HTMLCanvasElement) {
    // WebGL が使えないと例外になる。呼び出し側で捕まえて文章だけにする
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.camera.position.set(0.55, 1.5, 4.6);
    this.camera.lookAt(-0.1, 0.85, -0.6);
    this.viewerAnchor.position.copy(this.camera.position);
    this.scene.add(this.viewerAnchor);

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7f78, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(1.5, 3, 2.5);
    this.scene.add(sun);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(12, 64),
      new THREE.MeshToonMaterial({ color: 0xe9dfd3 }),
    );
    ground.rotation.x = -Math.PI / 2;
    this.scene.add(ground);

    new ResizeObserver(() => this.fit()).observe(canvas);
    new IntersectionObserver((entries) => {
      this.isIntersecting = entries.some((entry) => entry.isIntersecting);
      this.updateRunning();
    }).observe(canvas);
    document.addEventListener("visibilitychange", () => this.updateRunning());
    canvas.addEventListener("click", (event) => this.pick(event));
    this.fit();
    this.updateRunning();
  }

  add(actor: Actor) {
    this.actors.push(actor);
    this.scene.add(actor.root);
  }

  private fit() {
    const { clientWidth: width, clientHeight: height } = this.canvas;
    if (width === 0 || height === 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private updateRunning() {
    const shouldRun =
      this.isIntersecting && document.visibilityState === "visible";
    if (shouldRun === this.running) return;
    this.running = shouldRun;
    if (shouldRun) {
      // 止まっていたあいだの時間を、しぐさや向きの計算に入れない
      this.timer.reset();
      this.renderer.setAnimationLoop(() => this.frame());
    } else {
      this.renderer.setAnimationLoop(null);
    }
    this.reportStats(0);
  }

  private frame() {
    // タブの切り替え直後などで大きく飛ばないよう、1 フレームの時間に上限を置く
    this.timer.update();
    const deltaSeconds = Math.min(this.timer.getDelta(), 0.1);
    for (const actor of this.actors) actor.update(deltaSeconds);
    this.renderer.render(this.scene, this.camera);
    this.frames += 1;
    this.statsElapsed += deltaSeconds;
    if (this.statsElapsed >= 0.5) {
      this.reportStats(this.frames / this.statsElapsed);
      this.frames = 0;
      this.statsElapsed = 0;
    }
  }

  private reportStats(fps: number) {
    const { render, memory } = this.renderer.info;
    this.onStats?.({
      fps,
      calls: render.calls,
      triangles: render.triangles,
      textures: memory.textures,
      geometries: memory.geometries,
      running: this.running,
    });
  }

  private pick(event: MouseEvent) {
    const rect = this.canvas.getBoundingClientRect();
    const pointer = new THREE.Vector2(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(pointer, this.camera);
    const targets = this.actors.map((actor) => actor.hitTarget);
    const [hit] = raycaster.intersectObjects(targets, false);
    const actor = this.actors.find(
      (candidate) => candidate.hitTarget === hit?.object,
    );
    if (actor) this.onPick?.(actor);
  }
}
