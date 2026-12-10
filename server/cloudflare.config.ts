import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  accountId: "211e40aecb7e11abd3a8ba4db1225106",
  worker: {
    name: "alterneko",
    compatibilityDate: "2026-12-09",
    entrypoint,
    observability: { enabled: true },
    // id を書いていないので、cf deploy のときに D1 と KV が自動で作られる。
    env: {
      DB: bindings.d1({ name: "alterneko" }),
      OAUTH_KV: bindings.kv(),
    },
  },
});
