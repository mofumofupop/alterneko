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
    rmSync(STAGED_ASSETS_DIR, { recursive: true, force: true });
    for (const dir of SERVED_AVATAR_DIRS) {
      const from = join(AVATARS_DIR, dir);
      if (!existsSync(from)) {
        continue;
      }
      const to = join(STAGED_ASSETS_DIR, "avatars", dir);
      mkdirSync(to, { recursive: true });
      for (const file of readdirSync(from)) {
        if (SERVED_AVATAR_FILE.test(file)) {
          cpSync(join(from, file), join(to, file));
        }
      }
    }
    return { publicDir: STAGED_ASSETS_DIR };
  },
});

export default defineConfig({
  plugins: [avatarAssets(), cloudflare()],
});
