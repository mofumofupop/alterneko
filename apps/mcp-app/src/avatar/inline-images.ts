import * as THREE from "three";
import type {
  GLTFLoaderPlugin,
  GLTFParser,
} from "three/addons/loaders/GLTFLoader.js";

type ImageSourceLoader = GLTFParser["textureLoader"];

/**
 * GLB の中の画像を、blob: の URL を通さずに ImageBitmap にする loader。
 *
 * GLTFLoader は、GLB の中の画像をいったん blob: の URL にしてから fetch (か `<img>`) で読む。
 * MCP Apps のホストの既定の CSP は、`connect-src` を `connectDomains` だけに、`img-src` を `'self'` と `data:` だけに絞るので、
 * blob: の URL が拒まれて VRM のテクスチャが付かない (#55 で確かめた)。
 * GLTFLoader は、`isKTX2Loader` の印がある loader には bufferView のバイト列をそのまま `parse` に渡すので、その道を借りて、
 * バイト列から直接 `createImageBitmap` する。URL を作らないので CSP にかからない。
 */
class InlineImageLoader {
  readonly isKTX2Loader = true;

  constructor(private readonly fallback: ImageSourceLoader) {}

  /** uri で外を指す画像のときは、元の loader の結果 (ImageBitmap) をテクスチャに包む処理を GLTFLoader に任せる */
  get isImageBitmapLoader() {
    return (
      (this.fallback as { isImageBitmapLoader?: boolean })
        .isImageBitmapLoader === true
    );
  }

  parse(
    buffer: ArrayBuffer,
    onLoad: (texture: THREE.Texture) => void,
    onError: (error: unknown) => void,
  ) {
    // GLTFLoader の ImageBitmapLoader と同じ設定にする。上下の向きは GLTFLoader が flipY = false で扱う
    createImageBitmap(new Blob([buffer]), {
      premultiplyAlpha: "none",
      colorSpaceConversion: "none",
    }).then((bitmap) => {
      const texture = new THREE.Texture(bitmap);
      texture.needsUpdate = true;
      onLoad(texture);
    }, onError);
  }

  load(
    url: string,
    onLoad: (data: unknown) => void,
    onProgress: unknown,
    onError: (error: unknown) => void,
  ) {
    // TextureLoader と ImageBitmapLoader の load は、onLoad に渡すものの型だけが違う
    const fallback = this.fallback as unknown as {
      load: (...args: unknown[]) => unknown;
    };
    return fallback.load(url, onLoad, onProgress, onError);
  }
}

/**
 * GLTFLoader に登録する plugin。parser が使う画像の loader を InlineImageLoader に差し替える。
 * createImageBitmap がないブラウザでは何もしない (GLTFLoader の元の動き)。
 *
 * @example
 * loader.register(inlineImagesPlugin);
 */
export const inlineImagesPlugin = (parser: GLTFParser): GLTFLoaderPlugin => {
  if (typeof createImageBitmap === "function") {
    parser.textureLoader = new InlineImageLoader(
      parser.textureLoader,
    ) as unknown as ImageSourceLoader;
  }
  return { name: "ALTERNEKO_inline_images" };
};
