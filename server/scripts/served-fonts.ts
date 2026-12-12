import { readFileSync } from "node:fs";
import { join } from "node:path";

/** LINE Seed JP の fontsource のパッケージ (SIL OFL 1.1)。server の devDependencies に入れてある */
export const FONT_PACKAGE_DIR = join(
  import.meta.dirname,
  "../node_modules/@fontsource/line-seed-jp",
);

/** 配る太さ。Figma の UI 決定版で使う Regular と Bold だけ (#90) */
export const SERVED_FONT_WEIGHTS = [400, 700] as const;

/** fontsource の版。woff2 を置くフォルダの名前にして、中身が変わったら URL も変わるようにする */
export const fontPackageVersion = (packageDir = FONT_PACKAGE_DIR): string => {
  const { version } = JSON.parse(
    readFileSync(join(packageDir, "package.json"), "utf8"),
  ) as { version: unknown };
  if (typeof version !== "string" || !/^[0-9A-Za-z.+-]+$/.test(version)) {
    throw new Error(`fontsource の版を読めません: ${String(version)}`);
  }
  return version;
};

/** `/fonts/` の下で、woff2 と LICENSE を置くフォルダ (例: `line-seed-jp/5.3.3`) */
export const fontFilesDir = (version: string) => `line-seed-jp/${version}`;

/**
 * fontsource の太さごとの CSS を 1 つにまとめ、`/fonts/line-seed-jp.css` として配る CSS を作る。
 * - woff の行は消して woff2 だけを読ませる (MCP Apps のホストのブラウザはどれも woff2 を読める)
 * - `./files/` を、版を付けたフォルダ (`./line-seed-jp/<版>/`) に向け直す
 * fontsource の CSS は `unicode-range` で分割してあるので、ブラウザは画面に出る文字のファイルだけを読む。
 *
 * @example
 * buildFontStylesheet(["@font-face { src: url(./files/a-400-normal.woff2) format('woff2'), url(./files/a-400-normal.woff) format('woff'); }"], "5.3.3");
 * // => "... src: url(./line-seed-jp/5.3.3/a-400-normal.woff2) format('woff2'); ..."
 */
export const buildFontStylesheet = (
  sources: readonly string[],
  version: string,
): string => {
  const dir = `./${fontFilesDir(version)}/`;
  const body = sources
    .join("\n")
    .replaceAll(/,\s*url\(\.\/files\/[^)]+\.woff\)\s*format\('woff'\)/g, "")
    .replaceAll("url(./files/", `url(${dir}`);
  if (/\.woff\)/.test(body)) {
    throw new Error(
      "woff を消しきれていません。fontsource の CSS の形が変わった可能性があります",
    );
  }
  return [
    `/* LINE Seed JP (@fontsource/line-seed-jp ${version})。SIL Open Font License 1.1: ${dir}LICENSE.txt */`,
    body,
  ].join("\n");
};

/** CSS が参照している woff2 のファイル名。静的アセットに写すファイルを、CSS と同じものに絞る */
export const referencedFontFiles = (stylesheet: string, version: string) => {
  const dir = `./${fontFilesDir(version)}/`;
  const files = new Set<string>();
  for (const match of stylesheet.matchAll(/url\(([^)]+)\)/g)) {
    const url = match[1] ?? "";
    if (!url.startsWith(dir)) {
      throw new Error(`版のフォルダの外を指しています: ${url}`);
    }
    files.add(url.slice(dir.length));
  }
  return [...files];
};

/** fontsource のパッケージから、配る CSS と、写す woff2 のファイル名を読む */
export const readServedFonts = (packageDir = FONT_PACKAGE_DIR) => {
  const version = fontPackageVersion(packageDir);
  const stylesheet = buildFontStylesheet(
    SERVED_FONT_WEIGHTS.map((weight) =>
      readFileSync(join(packageDir, `${weight}.css`), "utf8"),
    ),
    version,
  );
  return {
    version,
    stylesheet,
    files: referencedFontFiles(stylesheet, version),
  };
};
