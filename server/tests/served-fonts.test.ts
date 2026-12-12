import { describe, expect, it } from "vitest";
import {
  buildFontStylesheet,
  readServedFonts,
  referencedFontFiles,
} from "../scripts/served-fonts.ts";

const FACE = `@font-face {
  font-family: 'LINE Seed JP';
  font-display: swap;
  font-weight: 400;
  src: url(./files/line-seed-jp-0-400-normal.woff2) format('woff2'), url(./files/line-seed-jp-0-400-normal.woff) format('woff');
  unicode-range: U+3000-303f;
}`;

describe("buildFontStylesheet", () => {
  it("woff を消し、woff2 を版を付けたフォルダに向け直す", () => {
    const css = buildFontStylesheet([FACE], "5.3.3");
    expect(css).toContain(
      "src: url(./line-seed-jp/5.3.3/line-seed-jp-0-400-normal.woff2) format('woff2');",
    );
    expect(css).not.toContain(".woff)");
    expect(css).not.toContain("./files/");
    expect(css).toContain("unicode-range: U+3000-303f;");
    expect(css).toContain("SIL Open Font License 1.1");
  });

  it("CSS が参照する woff2 のファイル名を返す", () => {
    const css = buildFontStylesheet([FACE], "5.3.3");
    expect(referencedFontFiles(css, "5.3.3")).toEqual([
      "line-seed-jp-0-400-normal.woff2",
    ]);
  });

  it("版のフォルダの外を指す URL があれば止める", () => {
    expect(() =>
      referencedFontFiles("src: url(../secret.woff2)", "5.3.3"),
    ).toThrow();
  });
});

describe("readServedFonts", () => {
  it("インストールした fontsource から Regular と Bold の woff2 だけを選ぶ", () => {
    const { stylesheet, files } = readServedFonts();
    expect(files.length).toBeGreaterThan(0);
    expect(files.every((file) => /-(400|700)-normal\.woff2$/.test(file))).toBe(
      true,
    );
    expect(stylesheet).toContain("font-display: swap");
  });
});
