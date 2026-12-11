import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { cloudflare } from "@cloudflare/vite-plugin";
import { defineConfig, type Plugin } from "vite";

const AVATARS_DIR = join(import.meta.dirname, "../assets/avatars");

/** 静的アセットにするファイルを写しておく場所。リポジトリには入らない */
const STAGED_ASSETS_DIR = join(
  import.meta.dirname,
  "node_modules/.alterneko-assets",
);

/** /avatars/ の下で配るフォルダ。source/ (.vroid など) は配らない (ADR-025) */
const SERVED_AVATAR_DIRS = ["runtime", "motions"];

const SERVED_AVATAR_FILE = /\.(vrm|vrma)$/i;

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
      const served = existsSync(from)
        ? readdirSync(from).filter((file) => SERVED_AVATAR_FILE.test(file))
        : [];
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

const ICON_FILE = join(
  import.meta.dirname,
  "../assets/brand/alterneko-icon.png",
);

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
 */
const brandAssets = (): Plugin => ({
  name: "alterneko-brand-assets",
  config: () => {
    mkdirSync(STAGED_ASSETS_DIR, { recursive: true });
    cpSync(ICON_FILE, join(STAGED_ASSETS_DIR, "icon.png"));
    writeFileSync(
      join(STAGED_ASSETS_DIR, "favicon.ico"),
      pngToIco(readFileSync(ICON_FILE)),
    );
  },
});

export default defineConfig({
  plugins: [avatarAssets(), brandAssets(), cloudflare()],
});
