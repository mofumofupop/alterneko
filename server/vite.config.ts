import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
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

export default defineConfig({
  plugins: [avatarAssets(), cloudflare()],
});
