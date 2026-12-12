import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, type Plugin } from "vite";
import {
  AVATARS_DIR,
  SERVED_AVATAR_DIRS,
  servedAvatarFiles,
} from "./scripts/served-avatars.ts";

/** 静的アセットにするファイルを写しておく場所。リポジトリには入らない */
const STAGED_ASSETS_DIR = join(
  import.meta.dirname,
  "node_modules/.alterneko-assets",
);

/**
 * assets/avatars/ の runtime/ と motions/ にある .vrm と .vrma だけを写し、Vite の publicDir にする。
 * publicDir に置いたファイルが Worker の静的アセットになる。assets/ をそのまま publicDir にすると、
 * README や、手元にあってコミットしていないファイルまで配ってしまう。
 * pnpm dev の途中でファイルを足したときは、server を起動し直すと配られる。
 */
const avatarAssets = (): Plugin => ({
  name: "alterneko-avatar-assets",
  config: () => {
    // フォルダごと消すと、pnpm dev の最中に別のターミナルで build したとき、dev の /avatars/ が一時的に取れなくなる。
    // 写し先は消さずに上書きし、元にないファイルだけを消す。
    for (const dir of SERVED_AVATAR_DIRS) {
      const from = join(AVATARS_DIR, dir);
      const to = join(STAGED_ASSETS_DIR, "avatars", dir);
      mkdirSync(to, { recursive: true });
      const served = servedAvatarFiles(dir);
      for (const file of served) {
        cpSync(join(from, file), join(to, file));
      }
      for (const file of readdirSync(to)) {
        if (!served.includes(file)) {
          rmSync(join(to, file), { recursive: true, force: true });
        }
      }
    }
    return { publicDir: STAGED_ASSETS_DIR };
  },
});

const BRAND_DIR = join(import.meta.dirname, "../assets/brand");
const ICON_FILE = join(BRAND_DIR, "alterneko-icon.png");

/**
 * PNG を 1 枚だけ入れた ICO を作る。ICO の中身は PNG のままでよい (Windows Vista 以降の形式)。
 * 幅と高さの欄は 1 バイトなので、256 以上は 0 と書く決まり。
 */
const pngToIco = (png: Buffer) => {
  // PNG の IHDR は先頭から 16 バイト目に幅、20 バイト目に高さがある。
  const sizeByte = (offset: number) => {
    const size = png.readUInt32BE(offset);
    return size >= 256 ? 0 : size;
  };
  const header = Buffer.alloc(6 + 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(sizeByte(16), 6);
  header.writeUInt8(sizeByte(20), 7);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(header.length, 18);
  return Buffer.concat([header, png]);
};

/**
 * assets/brand/ のアイコンを /icon.png と /favicon.ico で配る。
 * /icon.png は MCP の initialize で返すサーバーのアイコン (server/src/mcp/server-info.ts)。
 * /favicon.ico は、ドメインのファビコンを表示に使うクライアントやブラウザのため。
 * ロゴの .svg は /brand/ の下で配り、/authorize の画面のヘッダーで使う (server/src/identity/authorize.ts)。
 */
const brandAssets = (): Plugin => ({
  name: "alterneko-brand-assets",
  config: () => {
    mkdirSync(join(STAGED_ASSETS_DIR, "brand"), { recursive: true });
    cpSync(ICON_FILE, join(STAGED_ASSETS_DIR, "icon.png"));
    for (const file of readdirSync(BRAND_DIR).filter((name) =>
      name.endsWith(".svg"),
    )) {
      cpSync(join(BRAND_DIR, file), join(STAGED_ASSETS_DIR, "brand", file));
    }
    writeFileSync(
      join(STAGED_ASSETS_DIR, "favicon.ico"),
      pngToIco(readFileSync(ICON_FILE)),
    );
  },
});

const LINE_SEED_JP_DIR = join(
  import.meta.dirname,
  "node_modules/@fontsource/line-seed-jp",
);
const SERVED_FONT_WEIGHTS = ["400", "700"];

/**
 * Figma の UI と同じ LINE Seed JP を、/authorize のために /fonts/ の下で同じオリジンから配る。
 * 外のフォントのサービスを使うと、CSP やログインの画面を開いた人の情報の扱いを考え直すことになるため。
 * Fontsource の woff2 は文字の範囲ごとに分かれていて、ブラウザは画面の文字を含むファイルだけを取りに来る。
 * 使う太さの woff2 だけを写すので、CSS から woff の指定を外す。ライセンス (OFL 1.1) の文も一緒に置く。
 */
const fontAssets = (): Plugin => ({
  name: "alterneko-font-assets",
  config: () => {
    const to = join(STAGED_ASSETS_DIR, "fonts", "line-seed-jp");
    mkdirSync(join(to, "files"), { recursive: true });
    const css = SERVED_FONT_WEIGHTS.map((weight) =>
      readFileSync(join(LINE_SEED_JP_DIR, `${weight}.css`), "utf8").replace(
        /, url\([^)]+\.woff\) format\('woff'\)/g,
        "",
      ),
    ).join("\n");
    writeFileSync(join(to, "line-seed-jp.css"), css);
    for (const file of readdirSync(join(LINE_SEED_JP_DIR, "files")).filter(
      (name) =>
        SERVED_FONT_WEIGHTS.some((weight) =>
          name.endsWith(`-${weight}-normal.woff2`),
        ),
    )) {
      cpSync(join(LINE_SEED_JP_DIR, "files", file), join(to, "files", file));
    }
    cpSync(join(LINE_SEED_JP_DIR, "LICENSE"), join(to, "OFL.txt"));
  },
});

export default defineConfig({
  plugins: [avatarAssets(), brandAssets(), fontAssets(), cloudflare()],
});
