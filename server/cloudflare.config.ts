import { bindings, defineConfig } from "cf/config";
import { cloudflareResources } from "./cloudflare-resources.ts";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig(({ isPreview }) => {
  const resources = cloudflareResources[isPreview ? "preview" : "production"];
  return {
    accountId: "211e40aecb7e11abd3a8ba4db1225106",
    worker: {
      name: "alterneko",
      compatibilityDate: "2026-12-09",
      // Client ID Metadata Document を取りに行くときに、内部の宛先に届かないようにする (workers-oauth-provider が要求する)。
      compatibilityFlags: ["global_fetch_strictly_public"],
      entrypoint,
      observability: { enabled: true },
      // 本番は alterneko.mfmf.moe で受ける。プレビューは workers.dev の Preview URL で見る。
      domains: [
        { hostname: "alterneko.mfmf.moe", production: true, previews: false },
      ],
      previewUrls: true,
      // assets/avatars/ の .vrm と .vrma を /avatars/ の下で、LINE Seed JP を /fonts/ の下で、
      // assets/brand/ のアイコンを /icon.png と /favicon.ico で配る。
      // どのファイルを配るかは vite.config.ts で決める (ADR-025、ADR-032)。
      // CORS とキャッシュのヘッダーを付けるため、/avatars/ と /fonts/ の下は Worker が先に受ける。
      assets: { runWorkerFirst: ["/avatars/*", "/fonts/*"] },
      env: {
        ASSETS: bindings.assets(),
        DB: bindings.d1({ id: resources.d1DatabaseId }),
        // KV のバインディングには名前を書けない。deploy のたびに新しく作られないよう、作っておいた KV の id を書く。
        OAUTH_KV: bindings.kv({ id: resources.oauthKvId }),
        // アバターの .vrm と .vrma を置く R2。まだ配信には使わず、/avatars/ は静的アセットから配る (#68、ADR-030)。
        AVATARS: bindings.r2({ name: resources.avatarBucketName }),
      },
    },
  };
});
