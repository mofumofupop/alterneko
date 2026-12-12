import symbolSvg from "../../../../assets/brand/alterneko-symbol-light.svg?raw";
import wordmarkSvg from "../../../../assets/brand/alterneko-wordmark-light.svg?raw";

/**
 * App のヘッダーに、Figma から書き出したシンボルとワードマークを置く。
 * SVG はビルドで HTML に埋め込むので、ホストの CSP に関係なく出る。
 * 色はライト版の塗りを style.css で --logo-ink と --logo-main に置き換え、テーマに合わせる。
 */
export const mountLogo = (container: HTMLElement) => {
  container.setAttribute("role", "img");
  container.setAttribute("aria-label", "Alterneko");
  // 中身はリポジトリの SVG だけで、外から届いた文字列は入らない
  container.innerHTML = symbolSvg + wordmarkSvg;
  for (const svg of container.querySelectorAll("svg")) {
    svg.setAttribute("aria-hidden", "true");
  }
};
