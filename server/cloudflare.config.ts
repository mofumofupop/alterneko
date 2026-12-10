import { bindings, defineConfig } from "cf/config";
import { D1_DATABASE_ID } from "./d1-database.ts";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  accountId: "211e40aecb7e11abd3a8ba4db1225106",
  worker: {
    name: "alterneko",
    compatibilityDate: "2026-12-09",
    // Client ID Metadata Document を取りに行くときに、内部の宛先に届かないようにする (workers-oauth-provider が要求する)。
    compatibilityFlags: ["global_fetch_strictly_public"],
    entrypoint,
    observability: { enabled: true },
    env: {
      // 作っておいた alterneko の id を書く。id がないと、どのデータベースを使うかが deploy の自動作成まかせになる。
      DB: bindings.d1({ id: D1_DATABASE_ID }),
      // KV のバインディングには名前を書けない。deploy のたびに新しく作られないよう、作っておいた alterneko-oauth の id を書く。
      OAUTH_KV: bindings.kv({ id: "6029efcdf83e4ec4bc788a79010ef0f2" }),
      // パスワードのハッシュにかけるペッパー (ADR-011)。本番とプレビューはダッシュボードで、ローカルは server/.dev.vars で設定する。
      PASSWORD_PEPPER: bindings.secret(),
    },
  },
});
