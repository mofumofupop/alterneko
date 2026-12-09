import { defineConfig } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  accountId: "211e40aecb7e11abd3a8ba4db1225106",
  worker: {
    name: "alterneko",
    compatibilityDate: "2026-12-09",
    entrypoint,
    observability: { enabled: true },
  },
});
