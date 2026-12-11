/**
 * Worker が使う D1 と KV の id と、R2 のバケットの名前。cloudflare.config.ts とマイグレーションやアップロードのスクリプトがここから読む。秘密の値ではない。
 * プレビュー (main 以外のブランチ) は本番の設定を受け継がないので、本番のデータを触らないよう別のものを使う。
 */
export const cloudflareResources = {
  production: {
    d1DatabaseId: "49519fb6-586f-4475-bb92-395bbe2fbd1d",
    oauthKvId: "6029efcdf83e4ec4bc788a79010ef0f2",
    avatarBucketName: "alterneko-avatars",
  },
  preview: {
    d1DatabaseId: "29fb421c-9e77-4e4a-85df-2e4034a185a4",
    oauthKvId: "9594b8fbba2f47f5b9a1db212fc1df0f",
    avatarBucketName: "alterneko-avatars-preview",
  },
};

export type DeployTarget = keyof typeof cloudflareResources;
