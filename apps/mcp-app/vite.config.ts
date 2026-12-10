import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// MCP のホストはビューを 1 つの HTML リソースとして読み込むので、スクリプトとスタイルを HTML に埋め込む
export default defineConfig({
  plugins: [viteSingleFile()],
  // .local/ の VRM (gitignore 済み) は開発サーバーで読むだけで、ビルドに入れない
  build: { copyPublicDir: false, target: "es2022" },
  // server の cf dev (5173) とぶつからないよう、ビューの開発サーバーは 5174 にする
  server: { port: 5174, strictPort: true },
});
