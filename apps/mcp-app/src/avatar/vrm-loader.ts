import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import {
  MToonMaterial,
  VRMLoaderPlugin,
  VRMUtils,
  type VRM,
} from "@pixiv/three-vrm";
import type { Appearance } from "./appearance.ts";

export type LoadStats = {
  bytes: number;
  fetchMs: number;
  parseMs: number[];
  sharedTextures: number;
};

/**
 * 共通の VRM を 1 回だけ取得し、体の数だけ組み立てる。
 * 同じ ArrayBuffer を parse し直すと、マテリアルとボーンは体ごとに別になる (色替えと動きのため)。
 * テクスチャは 1 体目のものを使い回し、GPU のメモリに体の数だけ載らないようにする。
 */
export class SharedVrmSource {
  readonly stats: LoadStats = {
    bytes: 0,
    fetchMs: 0,
    parseMs: [],
    sharedTextures: 0,
  };
  private bytes: ArrayBuffer | undefined;
  private readonly textures = new Map<string, THREE.Texture>();
  private readonly loader = new GLTFLoader();

  constructor(private readonly url: string) {
    this.loader.register((parser) => new VRMLoaderPlugin(parser));
  }

  async fetch(onProgress?: (ratio: number) => void): Promise<void> {
    const startedAt = performance.now();
    const response = await fetch(this.url);
    if (!response.ok) {
      throw new Error(`VRM を取得できません (${response.status})`);
    }
    const total = Number(response.headers.get("content-length")) || 0;
    if (!response.body || total === 0) {
      this.bytes = await response.arrayBuffer();
    } else {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let loaded = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.byteLength;
        onProgress?.(loaded / total);
      }
      const merged = new Uint8Array(loaded);
      let offset = 0;
      for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
      }
      this.bytes = merged.buffer;
    }
    this.stats.bytes = this.bytes.byteLength;
    this.stats.fetchMs = performance.now() - startedAt;
  }

  async instantiate(appearance: Appearance, accessoryOverride?: string[]) {
    if (!this.bytes) throw new Error("VRM をまだ取得していません");
    const startedAt = performance.now();
    const gltf = await this.loader.parseAsync(this.bytes, "");
    const vrm = gltf.userData.vrm as VRM | undefined;
    if (!vrm) throw new Error("VRM の拡張が見つかりません");
    // three-vrm の推奨する軽量化。使っていない頂点とボーンを捨て、表情のモーフをまとめる
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
    VRMUtils.combineMorphs(vrm);
    // VRM 0.x は -Z を向いているので +Z に回す。VRM 1.0 では何もしない
    VRMUtils.rotateVRM0(vrm);
    vrm.scene.traverse((object) => {
      // ボーンで動かすと元の境界から外れるので、視錐台の外と誤判定されて消えないようにする
      object.frustumCulled = false;
    });
    this.shareTextures(vrm.scene);
    applyFurColor(vrm.scene, appearance.furColor);
    applyAccessories(vrm.scene, accessoryOverride ?? appearance.accessoryIds);
    this.stats.parseMs.push(performance.now() - startedAt);
    return vrm;
  }

  private shareTextures(root: THREE.Object3D) {
    forEachMaterial(root, (material) => {
      const record = material as unknown as Record<string, unknown>;
      for (const [key, value] of Object.entries(record)) {
        if (value instanceof THREE.Texture) {
          record[key] = this.reuse(value);
        }
      }
      if (material instanceof THREE.ShaderMaterial) {
        for (const uniform of Object.values(material.uniforms)) {
          if (uniform.value instanceof THREE.Texture) {
            uniform.value = this.reuse(uniform.value);
          }
        }
      }
    });
  }

  private reuse(texture: THREE.Texture): THREE.Texture {
    // 名前のないテクスチャは同じものか見分けられないので使い回さない
    if (!texture.name) return texture;
    const key = `${texture.name}|${texture.colorSpace}`;
    const shared = this.textures.get(key);
    if (!shared) {
      this.textures.set(key, texture);
      return texture;
    }
    if (shared === texture) return texture;
    // まだ GPU に上げていないので、参照を外せば GPU には載らない。
    // 画像 (ImageBitmap) は、ほかに参照が残っていたときに壊れないよう close せず GC に任せる
    texture.dispose();
    this.stats.sharedTextures += 1;
    return shared;
  }
}

const forEachMaterial = (
  root: THREE.Object3D,
  visit: (material: THREE.Material) => void,
) => {
  root.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials: THREE.Material[] = Array.isArray(object.material)
      ? object.material
      : [object.material];
    materials.forEach(visit);
  });
};

/** 名前に fur を含むマテリアルに毛並みの色を掛ける (docs/task-force-A/poc-vrm-conversion.md) */
const applyFurColor = (root: THREE.Object3D, color: number | undefined) => {
  if (color === undefined) return;
  const lit = new THREE.Color(color);
  const shade = lit.clone().multiplyScalar(0.72);
  forEachMaterial(root, (material) => {
    if (!material.name.toLowerCase().includes("fur")) return;
    if (material instanceof MToonMaterial) {
      material.color.copy(lit);
      material.shadeColorFactor.copy(shade);
    } else if ("color" in material && material.color instanceof THREE.Color) {
      material.color.copy(lit);
    }
  });
};

/** `acc_<id>` という名前のメッシュを、プリセットのアクセサリーに合わせて出し入れする */
const applyAccessories = (root: THREE.Object3D, accessoryIds: string[]) => {
  const showAll = accessoryIds.includes("all");
  root.traverse((object) => {
    const match = /^acc_(.+)$/.exec(object.name);
    if (!match?.[1]) return;
    // プリミティブが複数あるメッシュは子にも acc_ の名前が付くので、いちばん上だけを切り替える
    if (object.parent?.name.startsWith("acc_")) return;
    object.visible = showAll || accessoryIds.includes(match[1]);
  });
};
