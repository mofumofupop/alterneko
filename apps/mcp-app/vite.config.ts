import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// MCP のホストはビューを 1 つの HTML リソースとして読み込むので、スクリプトとスタイルを HTML に埋め込む
export default defineConfig({
  plugins: [viteSingleFile()],
});
