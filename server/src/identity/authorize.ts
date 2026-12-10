import {
  AuthorizationError,
  CimdFetchError,
  type ConsentDescription,
  type OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import { Hono } from "hono";
import * as z from "zod/v4";
import { LoginNameSchema, loginOrRegister, PasswordSchema } from "./users.ts";

/**
 * /authorize が使うバインディング。OAUTH_PROVIDER は OAuthProvider が defaultHandler の env に足す。
 * Env を使うと、cloudflare.config.ts がこのファイルの型から Env を作るので型が循環する。
 */
export type AuthorizeEnv = { DB: D1Database; OAUTH_PROVIDER: OAuthHelpers };

/** ログインしたユーザーのトークンに付ける props。ツールのハンドラーに ctx.props として届く */
export type AuthProps = { ownerId: string };

// 画面に出す値はクライアントが登録したものなので、すべてエスケープする。
const escape = (value: string) =>
  value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

/** 同意の画面に出すもの。パスワードを間違えたときに出し直せるよう、フォームにも載せる */
type ConsentView = Pick<
  ConsentDescription,
  "clientName" | "clientDomain" | "redirectHost" | "redirectIsLoopback"
>;

const ConsentViewSchema = z.object({
  clientName: z.string(),
  clientDomain: z.string().optional(),
  redirectHost: z.string(),
  redirectIsLoopback: z.boolean(),
});

const page = (title: string, body: string) => `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; max-width: 28rem; margin: 3rem auto; padding: 0 1rem; line-height: 1.6; }
  label { display: block; margin-top: 1rem; }
  input[type=text], input[type=password] { width: 100%; padding: .5rem; box-sizing: border-box; }
  .error { color: #b00020; }
  .warning { background: #fff4e5; padding: .5rem; }
  .actions { margin-top: 1.5rem; display: flex; gap: .5rem; }
</style>
${body}
</html>`;

const consentPage = (
  view: ConsentView,
  handle: string,
  options: { error?: string; loginName?: string } = {},
) => {
  const name = escape(view.clientName);
  const origin = view.clientDomain
    ? `<strong>${escape(view.clientDomain)}</strong> が公開しているアプリです。`
    : "このアプリは自分で登録したもので、名前は確かめられていません。";
  const loopback = view.redirectIsLoopback
    ? '<p class="warning">このパソコンの中のアプリに許可を送ります。いまそのアプリからログインを始めたときだけ進んでください。</p>'
    : "";
  const error = options.error
    ? `<p class="error">${escape(options.error)}</p>`
    : "";
  return page(
    `${view.clientName} に Alterneko の利用を許可する`,
    `<h1>${name} に Alterneko の利用を許可しますか？</h1>
<p>${origin} 許可は <strong>${escape(view.redirectHost)}</strong> に送られます。</p>
${loopback}
<p>ニックネームとパスワードを入れてください。初めて使うニックネームなら、そのパスワードで新しく登録します。</p>
${error}
<form method="post">
  <input type="hidden" name="handle" value="${escape(handle)}">
  <input type="hidden" name="view" value="${escape(JSON.stringify(view))}">
  <label>ニックネーム (32 文字まで)
    <input type="text" name="loginName" maxlength="32" autocomplete="username" value="${escape(options.loginName ?? "")}">
  </label>
  <label>パスワード (8 文字以上)
    <input type="password" name="password" maxlength="128" autocomplete="current-password">
  </label>
  <div class="actions">
    <button name="decision" value="approve">ログインして許可する</button>
    <button name="decision" value="deny" formnovalidate>許可しない</button>
  </div>
</form>`,
  );
};

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const htmlResponse = (html: string, status = 200, headers = new Headers()) => {
  headers.set("Content-Type", "text/html; charset=utf-8");
  return new Response(html, { status, headers });
};

const errorPage = (message: string) =>
  htmlResponse(
    page("ログインできませんでした", `<p class="error">${escape(message)}</p>`),
    400,
  );

/** ライブラリが投げる想定内のエラーを、リダイレクトか画面のエラーにする (docs/consent-page.md の表のとおり) */
const handleAuthorizationError = (error: unknown) => {
  if (error instanceof AuthorizationError && error.redirectTo) {
    return Response.redirect(error.redirectTo, 302);
  }
  if (error instanceof AuthorizationError) {
    return errorPage(
      `${error.description} もう一度、アプリからログインをやり直してください。`,
    );
  }
  if (error instanceof CimdFetchError) {
    return errorPage("このアプリを確かめられませんでした。");
  }
  throw error;
};

/**
 * OAuth の /authorize。ログインと同意を 1 枚の画面で行う (ADR-011)。
 * OAuthProvider の defaultHandler に渡す。
 */
export const authorizeApp = new Hono<{ Bindings: AuthorizeEnv }>();

authorizeApp.get("/authorize", async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  try {
    const request = await oauth.parseAuthRequest(c.req.raw);
    // describeConsent を先に呼ぶ。失敗したときに KV に何も残さないため。
    const details = await oauth.describeConsent(request);
    const consent = await oauth.beginConsent(request);
    return htmlResponse(
      consentPage(details, consent.handle),
      200,
      consent.headers,
    );
  } catch (error) {
    return handleAuthorizationError(error);
  }
});

authorizeApp.post("/authorize", async (c) => {
  const oauth = c.env.OAUTH_PROVIDER;
  const form = await c.req.raw.formData();
  const handle = String(form.get("handle") ?? "");
  try {
    if (form.get("decision") !== "approve") {
      const denied = await oauth.denyConsent(c.req.raw, handle);
      return new Response(null, { status: 302, headers: denied.headers });
    }

    // フォームの view は出し直すときの表示にだけ使う。許可の中身は approveConsent が KV から読む。
    const view = ConsentViewSchema.safeParse(
      parseJson(String(form.get("view") ?? "")),
    );
    const retry = (message: string, loginName?: string) =>
      view.success
        ? htmlResponse(
            consentPage(view.data, handle, { error: message, loginName }),
            400,
          )
        : errorPage("もう一度、アプリからログインをやり直してください。");

    const loginName = LoginNameSchema.safeParse(form.get("loginName"));
    if (!loginName.success) {
      return retry("ニックネームは 1〜32 文字で入れてください。");
    }
    const password = PasswordSchema.safeParse(form.get("password"));
    if (!password.success) {
      return retry(
        "パスワードは 8〜128 文字で入れてください。",
        loginName.data,
      );
    }
    const login = await loginOrRegister(
      c.env.DB,
      loginName.data,
      password.data,
    );
    if (!login.ok) {
      return retry(
        "パスワードが違います。初めて使うなら、別のニックネームにしてください。",
        loginName.data,
      );
    }

    // Alterneko はスコープで権限を分けないので、クライアントが求めたスコープをそのまま認める。
    const approved = await oauth.approveConsent(c.req.raw, handle);
    const props: AuthProps = { ownerId: login.ownerId };
    const { redirectTo } = await oauth.completeAuthorization({
      request: approved.request, // フォームではなく KV に置いた要求を使う
      userId: login.ownerId,
      metadata: {},
      scope: approved.request.scope,
      props,
    });
    approved.headers.set("Location", redirectTo);
    return new Response(null, { status: 302, headers: approved.headers });
  } catch (error) {
    return handleAuthorizationError(error);
  }
});
