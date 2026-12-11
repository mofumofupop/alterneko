import { createReadStream, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

const avatarsDir = fileURLToPath(
  new URL("../../assets/avatars", import.meta.url),
);

const contentTypes: Record<string, string> = {
  ".vrm": "model/gltf-binary",
  ".vrma": "model/gltf-binary",
  ".json": "application/json",
};

/**
 * 開発サーバーで、リポジトリの assets/avatars/ を /avatars/ に配る。
 * ローカルのホストの iframe からも取れるよう、CORS を開ける。ビルドには入れない。
 */
const serveAvatars = (): Plugin => ({
  name: "alterneko-serve-avatars",
  apply: "serve",
  configureServer(server) {
    server.middlewares.use("/avatars", (req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      const pathname = decodeURIComponent(
        new URL(req.url ?? "/", "http://localhost").pathname,
      );
      const filePath = resolve(avatarsDir, `.${pathname}`);
      const isFile = (() => {
        try {
          return statSync(filePath).isFile();
        } catch {
          return false;
        }
      })();
      // ないファイルを Vite に回すと index.html が 200 で返り、VRM の読み込みの失敗が分かりにくくなる
      if (!filePath.startsWith(avatarsDir + sep) || !isFile) {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.setHeader(
        "Content-Type",
        contentTypes[extname(filePath)] ?? "application/octet-stream",
      );
      createReadStream(filePath).pipe(res);
    });
  },
});

// MCP のホストはビューを 1 つの HTML リソースとして読み込むので、スクリプトとスタイルを HTML に埋め込む
export default defineConfig({
  plugins: [viteSingleFile(), serveAvatars()],
  build: { target: "es2022" },
  // server の cf dev (5173) とぶつからないよう、ビューの開発サーバーは 5174 にする (#39)
  server: { port: 5174, strictPort: true },
});
