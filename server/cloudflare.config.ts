import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  accountId: "211e40aecb7e11abd3a8ba4db1225106",
  worker: {
    name: "alterneko",
    compatibilityDate: "2026-12-09",
    entrypoint,
    observability: { enabled: true },
    env: {
      // id を書いていないので、cf deploy のときに自動で作られる。
      DB: bindings.d1({ name: "alterneko" }),
      // KV のバインディングには名前を書けない。deploy のたびに新しく作られないよう、作っておいた alterneko-oauth の id を書く。
      OAUTH_KV: bindings.kv({ id: "6029efcdf83e4ec4bc788a79010ef0f2" }),
    },
  },
});
