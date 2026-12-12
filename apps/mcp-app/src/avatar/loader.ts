import type { AvatarParts } from "@alterneko/contracts";
import { tint } from "./palette.ts";
import { VRMLoaderPlugin, VRMUtils, type VRM } from "@pixiv/three-vrm";
import {
  VRMAnimationLoaderPlugin,
  type VRMAnimation,
} from "@pixiv/three-vrm-animation";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { inlineImagesPlugin } from "./inline-images.ts";

const loader = new GLTFLoader();
// ホストの CSP で blob: が拒まれても、VRM のテクスチャを読めるようにする (#55)
loader.register(inlineImagesPlugin);
loader.register((parser) => new VRMLoaderPlugin(parser));
loader.register((parser) => new VRMAnimationLoaderPlugin(parser));

/** 同じ URL は 1 回だけ取得する。2 体が同じ共通の VRM を指すとき (ADR-015) に、取得が 1 回で済む */
const buffers = new Map<string, Promise<ArrayBuffer>>();

const fetchBuffer = (url: URL) => {
  const key = url.href;
  let buffer = buffers.get(key);
  if (!buffer) {
    buffer = fetch(url).then((response) => {
      if (!response.ok) throw new Error(`${response.status} ${url.href}`);
      return response.arrayBuffer();
    });
    // 失敗したものは残さず、次に呼ばれたときに取り直す
    buffer.catch(() => buffers.delete(key));
    buffers.set(key, buffer);
  }
  return buffer;
};

/**
 * VRM を体ごとに組み立てる。取得した ArrayBuffer は共有し、parse は体ごとに行う。
 * three-vrm の VRM は clone() で複製すると SpringBone やボーンの参照が壊れやすいため。
 */
export const loadVrm = async (url: URL, parts?: AvatarParts): Promise<VRM> => {
  const buffer = await fetchBuffer(url);
  const gltf = await loader.parseAsync(buffer, new URL(".", url).href);
  const vrm: VRM | undefined = gltf.userData.vrm;
  if (!vrm) throw new Error(`VRM ではありません: ${url.href}`);
  VRMUtils.removeUnnecessaryVertices(vrm.scene);
  VRMUtils.combineSkeletons(vrm.scene);
  // VRM 0.x は向きが逆なので、1.0 と同じく +Z を正面にそろえる
  VRMUtils.rotateVRM0(vrm);
  // SkinnedMesh の境界がボーンの動きに追いつかず、画面の端で消えることがあるため
  vrm.scene.traverse((object) => {
    object.frustumCulled = false;
  });
  if (parts) tint(vrm, parts);
  return vrm;
};

/** VRMA は体に依存しないので、1 つの URL につき 1 回だけ parse して使い回す */
const animations = new Map<string, Promise<VRMAnimation>>();

export const loadVrmAnimation = (url: URL): Promise<VRMAnimation> => {
  const key = url.href;
  let animation = animations.get(key);
  if (!animation) {
    animation = fetchBuffer(url).then(async (buffer) => {
      const gltf = await loader.parseAsync(buffer, new URL(".", url).href);
      const [first]: VRMAnimation[] = gltf.userData.vrmAnimations ?? [];
      if (!first) throw new Error(`VRMA ではありません: ${url.href}`);
      return first;
    });
    animation.catch(() => animations.delete(key));
    animations.set(key, animation);
  }
  return animation;
};
