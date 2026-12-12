import * as z from "zod/v4";

/** グラントに付けておく、接続の一覧に出す情報。KV から読むときは GrantMetadataSchema に通す */
export const GrantMetadataSchema = z.strictObject({
  clientName: z.string().optional(),
});
export type GrantMetadata = z.infer<typeof GrantMetadataSchema>;

/**
 * グラントの userId。ライブラリは userId を認可コードとトークンの先頭にそのまま入れるので、ownerId を使うと外に出る。
 * ownerId から推測できない値にするため、SHA-256 にかける。同じユーザーなら同じ値になるので、
 * listUserGrants と revokeGrant にはこの値を渡す。
 *
 * @example
 * await oauth.listUserGrants(await grantUserId(viewer.ownerId));
 */
export const grantUserId = async (ownerId: string) => {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`alterneko-grant:${ownerId}`),
  );
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
};

/**
 * アクセストークンを発行したグラントが、まだ KV にあるかを確かめる。ライブラリは /mcp でグラントを見ないので、
 * revokeGrant が KV の list の遅れでトークンを消し漏らすと、取り消した接続がトークンの期限まで使える (#76、ADR-031)。
 * ライブラリにはグラントを 1 件読む関数がないので、ライブラリが revokeGrant で消すキー `grant:{userId}:{grantId}` を直接読む。
 *
 * @example
 * if (!(await grantExists(env.OAUTH_KV, ctx.auth.token))) return new Response(null, { status: 401 });
 */
export const grantExists = async (kv: KVNamespace, token: string) => {
  const [userId] = token.split(":");
  return (await kv.get(`grant:${userId}:${grantIdOfToken(token)}`)) !== null;
};

/**
 * アクセストークンから、それを発行したグラントの ID を取り出す。ツールを呼んでいる接続を見分けるのに使う。
 * workers-oauth-provider のトークンは `{userId}:{grantId}:{secret}` の形 (ライブラリの Token の説明)。
 *
 * @example
 * grantIdOfToken(ctx.auth.token); // => "<grantId>"
 */
export const grantIdOfToken = (token: string) => {
  const [, grantId] = token.split(":");
  if (grantId === undefined || grantId === "") {
    throw new Error("アクセストークンにグラントの ID がない");
  }
  return grantId;
};
