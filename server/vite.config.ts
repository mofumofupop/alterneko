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
import {
  FONT_PACKAGE_DIR,
  fontFilesDir,
  readServedFonts,
} from "./scripts/served-fonts.ts";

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

/**
 * LINE Seed JP を /fonts/ の下で配る (#90、ADR-036)。
 * /fonts/line-seed-jp.css は版で変えないパスに置き、woff2 と LICENSE は /fonts/line-seed-jp/<版>/ に置く。
 * 古い版のフォルダは、アバターと同じく写し先を丸ごと消さずに、いまの版のほかだけを消す。
 */
const fontAssets = (): Plugin => ({
  name: "alterneko-font-assets",
  config: () => {
    const { version, stylesheet, files } = readServedFonts();
    const fontsDir = join(STAGED_ASSETS_DIR, "fonts");
    const to = join(fontsDir, fontFilesDir(version));
    mkdirSync(to, { recursive: true });
    for (const file of files) {
      cpSync(join(FONT_PACKAGE_DIR, "files", file), join(to, file));
    }
    // SIL OFL 1.1 は、フォントと一緒に著作権の表示とライセンスを配ることを求める
    cpSync(join(FONT_PACKAGE_DIR, "LICENSE"), join(to, "LICENSE.txt"));
    for (const file of readdirSync(to)) {
      if (file !== "LICENSE.txt" && !files.includes(file)) {
        rmSync(join(to, file), { force: true });
      }
    }
    const familyDir = join(fontsDir, "line-seed-jp");
    for (const dir of readdirSync(familyDir)) {
      if (dir !== version) {
        rmSync(join(familyDir, dir), { recursive: true, force: true });
      }
    }
    writeFileSync(join(fontsDir, "line-seed-jp.css"), stylesheet);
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

export default defineConfig({
  plugins: [avatarAssets(), brandAssets(), fontAssets(), cloudflare()],
});
