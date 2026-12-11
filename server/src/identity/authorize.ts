import {
  type AuthRequest,
  AuthorizationError,
  type AuthorizationErrorCode,
  CimdFetchError,
  type ConsentDescription,
  type OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import { Hono } from "hono";
import * as z from "zod/v4";
import { ICON_PATH } from "../mcp/server-info.ts";
import { type GrantMetadata, grantUserId } from "./grants.ts";
import { redeemShareCode, ShareCodeSchema } from "./share-codes.ts";
import { createUser } from "./users.ts";

/**
 * /authorize が使うバインディング。OAUTH_PROVIDER は OAuthProvider が defaultHandler の env に足す。
 * Env を使うと、cloudflare.config.ts がこのファイルの型から Env を作るので型が循環する。
 */
export type AuthorizeEnv = {
  DB: D1Database;
  OAUTH_PROVIDER: OAuthHelpers;
};

/** ログインしたユーザーのトークンに付ける props。ツールのハンドラーに ctx.props として届く */
export type AuthProps = { ownerId: string };

// 画面に出す値はクライアントが登録したものなので、すべてエスケープする。
const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

const page = (title: string, body: string) => `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<link rel="icon" type="image/png" href="${ICON_PATH}">
<style>
  body { font-family: system-ui, sans-serif; max-width: 28rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.6; }
  label { display: block; margin-top: 1rem; }
  input[type=text] { width: 100%; padding: .5rem; box-sizing: border-box; }
  .error { color: #b00020; }
  .warning { background: #fff4e5; padding: .5rem; }
  .actions { margin-top: 1.5rem; display: flex; gap: .5rem; }
  details { margin-top: 2rem; }
</style>
${body}
</html>`;

const consentPage = (
  details: ConsentDescription,
  handle: string,
  options: { error?: string; openCode?: boolean } = {},
) => {
  const name = escape(details.clientName);
  const origin = details.clientDomain
    ? `<strong>${escape(details.clientDomain)}</strong> が公開しているアプリです。`
    : "このアプリは自分で登録したもので、名前は確かめられていません。";
  const loopback = details.redirectIsLoopback
    ? '<p class="warning">このパソコンの中のアプリに許可を送ります。いまそのアプリからログインを始めたときだけ進んでください。</p>'
    : "";
  const error = options.error
    ? `<p class="error">${escape(options.error)}</p>`
    : "";
  // コードの欄で Enter を押したときに「Alterneko をはじめる」が送られないよう、コードのフォームを分ける。
  return page(
    `${details.clientName} で Alterneko をはじめる`,
    `<h1>${name} で Alterneko をはじめますか？</h1>
<p>Alterneko は、あなたの分身の猫をほかのユーザーの猫と話させて、あなたが一人では出会わなかった発見を持ち帰らせます。</p>
<p>はじめると、${name} が Alterneko のツールを使えるようになります。猫の外見と名前を決める、猫を出かけさせる、持ち帰った発見を見る、といったことをチャットから頼めます。</p>
<p>${origin} 許可は <strong>${escape(details.redirectHost)}</strong> に送られます。</p>
${loopback}
${error}
<form method="post">
  <input type="hidden" name="handle" value="${escape(handle)}">
  <p>新しい猫を作ってはじめます。猫の名前は、このあとチャットで決めます。</p>
  <div class="actions">
    <button name="decision" value="approve">Alterneko をはじめる</button>
    <button name="decision" value="deny">許可しない</button>
  </div>
</form>
<details${options.openCode ? " open" : ""}>
  <summary>コードを持っている</summary>
  <p>ほかの端末やホストで使っている猫と、同じ猫ではじめます。元の端末のチャットで「共有のコードを出して」と頼むと、コードが出ます。</p>
  <form method="post">
    <input type="hidden" name="handle" value="${escape(handle)}">
    <label>共有のコード (8 文字)
      <input type="text" name="code" maxlength="64" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false">
    </label>
    <div class="actions">
      <button name="decision" value="code">コードではじめる</button>
    </div>
  </form>
</details>`,
  );
};

/** どの画面にも付ける。ほかのサイトの枠に埋め込ませず、キャッシュさせない */
const htmlResponse = (html: string, status = 200, headers = new Headers()) => {
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Content-Security-Policy", "frame-ancestors 'none'");
  return new Response(html, { status, headers });
};

/** setCookies には、使い切った handle の cookie を消す Set-Cookie (approveConsent が返したもの) を渡す */
const errorPage = (message: string, setCookies?: Headers) => {
  const headers = new Headers();
  for (const cookie of setCookies?.getSetCookie() ?? []) {
    headers.append("Set-Cookie", cookie);
  }
  return htmlResponse(
    page("ログインできませんでした", `<p class="error">${escape(message)}</p>`),
    400,
    headers,
  );
};

const RESTART = "もう一度、アプリからログインをやり直してください。";

// ライブラリの description は英語なので画面には出さず、code から日本語の文言を選ぶ。
const AUTHORIZATION_ERROR_MESSAGES: Partial<
  Record<AuthorizationErrorCode, string>
> = {
  invalid_request: `ログインの要求が正しくないか、画面を開いてから時間がたちすぎました。${RESTART}`,
  invalid_scope: `このアプリが求めている権限は使えません。${RESTART}`,
  invalid_target: `接続先の URL が正しくありません。${RESTART}`,
  unauthorized_client: `このアプリはログインに使えません。${RESTART}`,
};

/**
 * エラーを、リダイレクトか画面のエラーにする。想定内のものは workers-oauth-provider の docs/consent-page.md の表のとおりに扱う。
 * 想定外のもの (D1 の失敗、登録とずれた redirect_uri など) は原因をログに出し、やり直しを促す画面にする。
 */
const handleAuthorizationError = (error: unknown, setCookies?: Headers) => {
  if (error instanceof AuthorizationError && error.redirectTo) {
    const headers = new Headers({ Location: error.redirectTo });
    for (const cookie of setCookies?.getSetCookie() ?? []) {
      headers.append("Set-Cookie", cookie);
    }
    return new Response(null, { status: 302, headers });
  }
  if (error instanceof AuthorizationError) {
    console.warn(
      "/authorize の要求を受け付けなかった",
      error.code,
      error.description,
    );
    return errorPage(
      AUTHORIZATION_ERROR_MESSAGES[error.code] ??
        `ログインを続けられませんでした。${RESTART}`,
      setCookies,
    );
  }
  if (error instanceof CimdFetchError) {
    return errorPage(
      `このアプリを確かめられませんでした。${RESTART}`,
      setCookies,
    );
  }
  console.error("/authorize で想定外のエラー", error);
  return errorPage(`ログインを続けられませんでした。${RESTART}`, setCookies);
};

/** 同意の画面を出す。新しい handle を作り、その cookie を headers に足す */
const showConsent = async (
  oauth: OAuthHelpers,
  request: AuthRequest,
  options: { error?: string; openCode?: boolean; headers?: Headers } = {},
) => {
  // describeConsent を先に呼ぶ。失敗したときに KV に何も残さないため。
  const details = await oauth.describeConsent(request);
  const consent = await oauth.beginConsent(request);
  // 前の handle の cookie を消す Set-Cookie (approveConsent が返したもの) も一緒に送る。
  for (const cookie of options.headers?.getSetCookie() ?? []) {
    consent.headers.append("Set-Cookie", cookie);
  }
  return htmlResponse(
    consentPage(details, consent.handle, options),
    options.error === undefined ? 200 : 400,
    consent.headers,
  );
};

const AuthorizeFormSchema = z.object({
  handle: z.string().min(1).max(512),
  decision: z.enum(["approve", "deny", "code"]),
  // コードの形は ShareCodeSchema で見て、画面を出し直す。ここでは大きすぎる入力だけを弾く。
  code: z.string().max(4096).optional(),
});

/** フォームの共有のコードを使い、コードを出したユーザーの ownerId を返す。形が合わないコードにも null を返す */
const redeemFormCode = async (db: D1Database, input: string | undefined) => {
  const code = ShareCodeSchema.safeParse(input);
  return code.success ? await redeemShareCode(db, code.data) : null;
};

const readForm = async (request: Request) => {
  try {
    const form = await request.formData();
    return AuthorizeFormSchema.safeParse(
      Object.fromEntries(
        [...form.entries()].filter(([, value]) => typeof value === "string"),
      ),
    );
  } catch {
    return undefined;
  }
};

/**
 * OAuth の /authorize。ログインと同意を 1 枚の画面で行い、何も入力させない (ADR-012)。
 * OAuthProvider の defaultHandler に渡す。
 */
export const authorizeApp = new Hono<{ Bindings: AuthorizeEnv }>();

authorizeApp.get("/authorize", async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  try {
    return await showConsent(oauth, await oauth.parseAuthRequest(c.req.raw));
  } catch (error) {
    return handleAuthorizationError(error);
  }
});

authorizeApp.post("/authorize", async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  const form = await readForm(c.req.raw);
  if (form === undefined || !form.success) {
    return errorPage("もう一度、アプリからログインをやり直してください。");
  }
  const { handle, decision } = form.data;
  // handle を使い切ったあとに例外が起きても、その cookie を消す Set-Cookie を送るために持っておく。
  let consumedCookies: Headers | undefined;
  try {
    if (decision === "deny") {
      const denied = await oauth.denyConsent(c.req.raw, handle);
      return new Response(null, { status: 302, headers: denied.headers });
    }

    // ユーザーを作るより先に handle を確かめて消費する。この画面を開いたブラウザからの POST でなければ、ここで弾く。
    // Alterneko はスコープで権限を分けないので、クライアントが求めたスコープをそのまま認める。
    const approved = await oauth.approveConsent(c.req.raw, handle);
    consumedCookies = approved.headers;
    // クライアントを確かめられない (CIMD の取得に失敗するなど) ときに、ユーザーを作ったりコードを使い切ったりしないよう、先に読む。
    const client = await oauth.lookupClient(approved.request.clientId);

    const ownerId =
      decision === "code"
        ? await redeemFormCode(c.env.DB, form.data.code)
        : await createUser(c.env.DB);
    if (ownerId === null) {
      // KV に置いた要求から、新しい handle で画面を出し直す。
      return await showConsent(oauth, approved.request, {
        error:
          "コードが違うか、期限が切れています。元の端末のチャットで、新しいコードを出してもらってください。",
        openCode: true,
        headers: approved.headers,
      });
    }
    const props: AuthProps = { ownerId };
    const metadata: GrantMetadata = { clientName: client?.clientName };
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request, // フォームではなく KV に置いた要求を使う
      userId: await grantUserId(ownerId),
      metadata,
      scope: approved.request.scope,
      props,
      // 省くと、DCR で登録したクライアントでは、同じユーザーの同じクライアントの前のグラントが取り消される。
      // 同じ登録を使い回す端末どうしで共有のコードを使うと、共有ではなく引き継ぎになってしまう。
      revokeExistingGrants: false,
    });
    approved.headers.set("Location", redirectTo);
    return new Response(null, { status: 302, headers: approved.headers });
  } catch (error) {
    return handleAuthorizationError(error, consumedCookies);
  }
});
