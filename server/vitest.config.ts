import { defineConfig } from "vitest/config";

// vite.config.ts の Cloudflare のプラグインを読むと、テストのたびに Worker と秘密の値が要る。
// テストは Worker の外で動く関数だけを試すので、プラグインなしで動かす。
export default defineConfig({
  test: { include: ["tests/**/*.test.ts"] },
});
