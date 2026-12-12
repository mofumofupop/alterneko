import {
  type AuthRequest,
  AuthorizationError,
  type AuthorizationErrorCode,
  CimdFetchError,
  type ConsentDescription,
  type OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import { FONT_STYLESHEET_PATH } from "@alterneko/contracts";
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

const BRAND_PATH = "/brand";

// ライトとダークで線の色が違う Figma のロゴをそのまま使い、picture で切り替える (#75)。
const brandImage = (name: string, alt: string) => `<picture>
  <source srcset="${BRAND_PATH}/alterneko-${name}-dark.svg" media="(prefers-color-scheme: dark)">
  <img class="${name}" src="${BRAND_PATH}/alterneko-${name}-light.svg" alt="${alt}">
</picture>`;

// 共有のコードの欄の色を決める pattern。ShareCodeSchema と同じく、区切りのハイフンと空白、全角と半角、大文字と小文字の違いは数えない。
// 中身が正しいかは見ず、8 文字かどうかだけを見る。
const SHARE_CODE_PATTERN = String.raw`[\s\-－]*(?:[0-9A-Za-z０-９Ａ-Ｚａ-ｚ][\s\-－]*){8}`;

// LINE Seed JP は server が静的アセットとして同じオリジンから配る (vite.config.ts の fontAssets、ADR-036)。
// App と同じ CSS を読む。パスは contracts の FONT_STYLESHEET_PATH (/fonts/line-seed-jp.css)。

// 値は Figma の「UI 決定版」の部品と変数「UI 現状」(Light と Dark) に合わせ、App と見た目を揃える (#75)。
// ダークの枠だけのボタン (許可しない、コードではじめる) は、Figma の変数と違って枠の線を付けない。線の幅は残してライトと寸法を揃える。
// 共有のコードの欄は、8 文字以外をパレットの Pink、8 文字を Mint にする。ライトとダークで同じ値を使う。
const STYLE = `
:root {
  color-scheme: light dark;
  --page-bg: #f9f9f7; --app-bg: #f3fafa; --app-frame: #07333f; --app-line: #07333f4d;
  --text-primary: #07333f; --text-secondary: #395c65;
  --label-bg: #07333f; --label-text: #f3fafa;
  --button-primary-bg: #07333f; --button-primary-text: #f3fafa;
  --button-secondary-bg: #f3fafa; --button-secondary-text: #07333f; --button-secondary-border: #07333f;
  --field-bg: #ffffff; --code-invalid: #ff2e88; --code-valid: #01dfca; --focus: #07333f;
}
@media (prefers-color-scheme: dark) {
  :root {
    --page-bg: #20201f; --app-bg: #07333f; --app-frame: #01dfca; --app-line: #f3fafa4d;
    --text-primary: #f3fafa; --text-secondary: #cdd6d9;
    --label-bg: #01dfca; --label-text: #07333f;
    --button-primary-bg: #f3fafa; --button-primary-text: #07333f;
    --button-secondary-bg: #517079; --button-secondary-text: #f3fafa; --button-secondary-border: transparent;
    --field-bg: #041f26; --focus: #01dfca;
  }
}
* { box-sizing: border-box; }
body {
  margin: 0; padding: 64px 16px; background: var(--page-bg); color: var(--text-primary);
  font-family: "LINE Seed JP", system-ui, sans-serif; font-size: 1rem; line-height: 1.5;
  -webkit-font-smoothing: antialiased; -moz-osx-font-smoothing: grayscale;
}
.app {
  max-width: 720px; margin: 0 auto; background: var(--app-bg);
  border: 3px solid var(--app-frame); border-radius: 10px; overflow: hidden;
}
.app-header {
  display: flex; align-items: center; gap: 8px; min-height: 52px; padding-inline: 12px;
  border-block-end: 3px solid var(--app-frame);
}
.symbol { display: block; width: 19.15px; height: 25.383px; }
.wordmark { display: block; width: 114.086px; height: 18.698px; }
main { display: flex; flex-direction: column; gap: 12px; padding: 20px 24px; }
h1 { margin: 0; font-size: 1.875rem; font-weight: 700; line-height: 1.3; text-wrap: balance; }
p { margin: 0; text-wrap: pretty; overflow-wrap: break-word; }
.prompt { position: relative; padding-inline-start: 16px; }
.prompt::before { content: ">" / ""; position: absolute; inset-inline-start: 0; }
.prompt.error { font-weight: 700; }
.label { display: flex; margin-block-start: 12px; }
form { display: flex; flex-direction: column; gap: 12px; }
main > form { margin-block-start: 12px; }
.label span {
  padding: 4px 28px 4px 10px; border-radius: 999px; background: var(--label-bg); color: var(--label-text);
  font-size: .875rem; font-weight: 700; line-height: 1.5;
}
.actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
button {
  min-height: 40px; padding-inline: 18px; border-radius: 8px; font: inherit; font-weight: 700; cursor: pointer;
  border: .5px solid var(--button-secondary-border); background: var(--button-secondary-bg); color: var(--button-secondary-text);
}
button.primary { border-color: var(--button-primary-bg); background: var(--button-primary-bg); color: var(--button-primary-text); }
details { margin-block-start: 8px; padding-block-start: 8px; border-block-start: .5px solid var(--app-line); }
details > :not(summary) { margin-block-start: 12px; }
summary { min-height: 40px; display: list-item; padding-block: 8px; font-weight: 700; cursor: pointer; }
label { display: block; font-size: .875rem; font-weight: 700; color: var(--text-secondary); }
input[type=text] {
  display: block; width: 100%; max-width: 240px; min-height: 40px; margin-block-start: 6px; padding-inline: 12px;
  border: 2px solid var(--code-state); border-radius: 8px; background: var(--field-bg); color: var(--text-primary);
  font: inherit; font-size: 1rem; letter-spacing: .1em;
}
input[type=text]:invalid { --code-state: var(--code-invalid); }
input[type=text]:valid { --code-state: var(--code-valid); }
:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
/* 欄の輪は枠と同じ色にし、隙間を空けずに枠の外へ付ける。枠と輪が二重の線に見えず、フォーカスしたときは太い 1 本の線になる。 */
input[type=text]:focus-visible { outline-color: var(--code-state); outline-offset: 0; }
@media (max-width: 480px) {
  body { padding-block: 16px; }
  main { padding: 16px; }
  h1 { font-size: 1.5rem; }
}
`;

const page = (title: string, body: string) => `<!doctype html>
<html lang="ja">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<link rel="icon" type="image/png" href="${ICON_PATH}">
<link rel="stylesheet" href="${FONT_STYLESHEET_PATH}">
<style>${STYLE}</style>
<div class="app">
<header class="app-header">${brandImage("symbol", "")}${brandImage("wordmark", "Alterneko")}</header>
<main>
${body}
</main>
</div>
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
  // 偽のアプリに許可を出させないための注意書きなので、小見出しを付けて目立たせる (#75)。
  const loopback = details.redirectIsLoopback
    ? `<p class="label"><span>注意</span></p>
<p class="prompt">このパソコンの中のアプリに許可を送ります。いまそのアプリからログインを始めたときだけ進んでください。</p>`
    : "";
  // エラーはコードが違うときにしか出ないので、コードの欄の説明として読み上げさせる。
  const error = options.error
    ? `<p class="prompt error" id="code-error" role="alert">${escape(options.error)}</p>`
    : "";
  const codeErrorAttributes = options.error
    ? ' aria-invalid="true" aria-describedby="code-error" autofocus'
    : "";
  // コードの欄で Enter を押したときに「Alterneko をはじめる」が送られないよう、コードのフォームを分ける。
  // pattern は欄の色のためだけに使い、送るのは止めない (novalidate)。違うコードはサーバーが確かめて文で知らせる。
  return page(
    `${details.clientName} で Alterneko をはじめる`,
    `<h1>${name} で Alterneko をはじめますか？</h1>
<p class="prompt">Alterneko は、あなたの分身の猫をほかのユーザーの猫と話させて、あなたが一人では出会わなかった発見を持ち帰らせます。</p>
<p class="prompt">はじめると、${name} が Alterneko のツールを使えるようになります。猫の外見と名前を決める、猫を出かけさせる、持ち帰った発見を見る、といったことをチャットから頼めます。</p>
<p class="label"><span>許可を送る先</span></p>
<p class="prompt">${origin}許可は <strong>${escape(details.redirectHost)}</strong> に送られます。</p>
${loopback}
<form method="post">
  <input type="hidden" name="handle" value="${escape(handle)}">
  <p class="prompt">新しい猫を作ってはじめます。猫の名前は、このあとチャットで決めます。</p>
  <div class="actions">
    <button name="decision" value="deny">許可しない</button>
    <button class="primary" name="decision" value="approve">Alterneko をはじめる</button>
  </div>
</form>
<details${options.openCode ? " open" : ""}>
  <summary>コードを持っている</summary>
  <p class="prompt">ほかの端末やホストで使っている猫と、同じ猫ではじめます。元の端末のチャットで「共有のコードを出して」と頼むと、コードが出ます。</p>
  ${error}
  <form method="post" novalidate>
    <input type="hidden" name="handle" value="${escape(handle)}">
    <label>共有のコード (8 文字)
      <input type="text" name="code" maxlength="64" required pattern="${SHARE_CODE_PATTERN}" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false"${codeErrorAttributes}>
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
    page(
      "ログインできませんでした",
      `<h1>ログインできませんでした</h1>\n<p class="prompt">${escape(message)}</p>`,
    ),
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
