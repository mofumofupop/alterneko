import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// MCP hosts load the view as one HTML resource, so scripts and styles are inlined.
export default defineConfig({
  plugins: [viteSingleFile()],
});
