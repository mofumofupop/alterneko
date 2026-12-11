# ADR-028: MCP サーバーの表示名を Alterneko にし、アイコンを server から配る

- 日付: 2026-12-12
- ステータス: Proposed (B 担当のまろん｡が決めた。PR でレビューを受ける)
- 背景: Claude や ChatGPT にこのサーバーを登録すると、クライアントはサーバーの情報 (MCP の initialize で返す `serverInfo`) を表示に使う。これまでの `serverInfo` は `name: "alterneko"` だけで、表示名もアイコンもなかった。tsubame がアイコンの画像 (800×800 の PNG) を作った。MCP の仕様は 2025-11-25 から、`serverInfo` に表示名の `title` とアイコンの `icons` を書けるようにしている。@modelcontextprotocol/server 2.5.0 もこの 2 つに対応している
- 決定:
  - アイコンの画像は `assets/brand/alterneko-icon.png` に置く
  - server は、その画像を静的アセットとして `/icon.png` で配る。同じ画像を PNG のまま入れた ICO を `/favicon.ico` で配る。どちらも `vite.config.ts` がビルドのときに `assets/brand/` から写す。Worker を通らないので、CPU 時間を使わない
  - `serverInfo` に `title: "Alterneko"` と、`icons` (リクエストを受けた origin の `/icon.png`) を入れる。origin は App のアセットと同じく、リクエストから決める ([ADR-025](025-self-made-assets-from-server.md))
  - ログインの画面 (`/authorize`) にも `/icon.png` をファビコンとして付ける
- 理由: `serverInfo` の `title` と `icons` は仕様で決まった場所なので、対応しているクライアントは設定なしで表示できる。`/favicon.ico` は、`serverInfo` を読まずにドメインのファビコンを表示に使うクライアントやブラウザのために置く。画像の URL を origin から作れば、本番、プレビュー、ローカルで値を書き分けずに済む
- 代償: 表示するかどうかはクライアントが決める。claude.ai のカスタムコネクタは、`icons` を返しても汎用のアイコンを出すという報告がある。ChatGPT の開発者モードのアプリは、登録した人が名前とロゴを設定画面で変えられる。どちらも、このサーバーの側では変えられない
- 次に検証すること:
  - Claude (claude.ai と Claude Code)、ChatGPT、MCP Inspector で、表示名とアイコンが出るか
