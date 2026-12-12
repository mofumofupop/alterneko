# 開発の進め方

このリポジトリのフォルダ構成と、手元で動かす方法、PR までの流れをまとめます。Task Force の分け方と依存の向きは [architecture.md](architecture.md) にあります。

## フォルダ構成

```text
.
├── apps/mcp-app/          # A: MCP App のビュー。Vite で 1 つの HTML にビルドする
├── server/                # B: MCP サーバー (Cloudflare Worker)。エンドポイントは /mcp
├── packages/contracts/    # C: A と B が共通で使う型、zod のスキーマ、fixture、契約テスト
├── assets/
│   ├── avatars/           # 自前のアバターの .vrm と .vrma。server が /avatars/ で配る。.vroid はコミットしない
│   └── brand/             # ロゴなど
├── docs/                  # 共有コンテキスト、決定の記録
├── .github/               # CI、Issue と PR のテンプレート
├── AGENTS.md              # AI エージェント向けの作業ルール (CLAUDE.md から読み込む)
├── package.json           # ルートのスクリプト
├── pnpm-workspace.yaml    # ワークスペースの定義
└── tsconfig.base.json     # 各パッケージが継承する TypeScript の設定
```

パッケージ名は次のとおりです。

| フォルダ | パッケージ名 |
| --- | --- |
| `apps/mcp-app` | `@alterneko/mcp-app` |
| `server` | `@alterneko/server` |
| `packages/contracts` | `@alterneko/contracts` |

`@alterneko/contracts` はビルドせず、`src/index.ts` をそのまま import します。`apps/mcp-app` と `server` は `workspace:*` で参照しています。

## リポジトリ

開発は [mofumofupop/alterneko](https://github.com/mofumofupop/alterneko) で行います。Issue、PR、Projects もこちらを使います。

[p2hacks2026/pre-04](https://github.com/p2hacks2026/pre-04) は P2HACKS2026 に提出するためのミラーです。alterneko に push したりブランチを消したりすると、`.github/workflows/mirror.yml` が全ブランチとタグを pre-04 に上書きで反映します。コミットはそのまま送るので、SHA と author は両方で同じです。pre-04 に直接 push したコミットは次の反映で消えるので、pre-04 には push しません。

ミラーは alterneko の Secret `MIRROR_TOKEN` にある fine-grained personal access token で pre-04 に書き込みます。p2hacks2026 の org では deploy key が無効になっているためです。トークンの対象は pre-04 だけで、権限は Contents と Workflows の書き込みです。Workflows の権限がないと `.github/workflows/` を変えたコミットを送れません。トークンの期限が切れたらミラーの Action が失敗するので、作り直して `gh secret set MIRROR_TOKEN -R mofumofupop/alterneko` で登録し直します。

```sh
git clone https://github.com/mofumofupop/alterneko.git
```

## 必要なもの

- Node.js 24.22 以上
- pnpm 11.22 (`package.json` の `packageManager` で固定)

npm と yarn は使いません。Cloudflare の操作には `cf` CLI を使います。`cf` は `server` の devDependencies に入っているので、別にインストールする必要はありません。Wrangler の設定ファイルは追加しません。

## セットアップ

```sh
pnpm install
```

秘密の値は `server/.dev.vars` に置きます。いまは秘密の値が要りません (ADR-012 でパスワードのペッパーを使わなくなりました)。

`.dev.vars` は `.gitignore` に入っています。値の例を共有するときは、値を空にした `.dev.vars.example` をコミットします。

## コマンド

ルートで実行するもの:

| コマンド | 内容 |
| --- | --- |
| `pnpm dev` | `apps/mcp-app` をビルドしてから、`server` をローカルで起動する (`cf dev`)。App を変えたら `pnpm build:app` でビルドし直す |
| `pnpm build` | `apps/mcp-app` をビルドしてから、`server` をビルドする (`cf build`) |
| `pnpm build:app` | `apps/mcp-app` を 1 つの HTML にビルドする。`server` はこの HTML を App のリソースとして埋め込む (ADR-020) |
| `pnpm deploy` | `apps/mcp-app` をビルドしてから、`server` を手でデプロイする (`cf deploy`)。ふだんは Workers Builds がデプロイするので使わない。権限のある人だけ |
| `pnpm db:migrate:local` | ローカルの D1 にマイグレーションを流す |
| `pnpm db:migrate:remote` | 本番の D1 にマイグレーションを流す。ふだんは Workers Builds が流す。権限のある人だけ |
| `pnpm db:migrate:preview` | プレビュー用の D1 にマイグレーションを流す。ふだんは Workers Builds が流す。権限のある人だけ |
| `pnpm avatars:upload:local` | `assets/avatars/` の `.vrm` と `.vrma` を、ローカルの R2 に入れる |
| `pnpm avatars:upload:remote` | 同じファイルを本番の R2 に上げる。権限のある人だけ |
| `pnpm avatars:upload:preview` | 同じファイルをプレビュー用の R2 に上げる。権限のある人だけ |
| `pnpm typecheck` | すべてのパッケージの型チェック |
| `pnpm test` | テストを実行する。`packages/contracts` の契約テスト、`server/tests` のテスト、`apps/mcp-app` のテスト (どれも Vitest) |
| `pnpm lint` | oxlint で静的解析する |
| `pnpm format` | oxfmt で整形する |
| `pnpm format:check` | 整形されているかを確かめる |
| `pnpm inspector` | MCP Inspector をブラウザで開き、ローカルの server (`http://localhost:5173/mcp`) につなぐ |

パッケージごとに実行するもの:

```sh
pnpm --filter @alterneko/mcp-app dev     # ビューだけを Vite で開く
pnpm --filter @alterneko/mcp-app build   # dist/index.html を作る
```

ビューの開発サーバーは 5174 で開きます (server の `cf dev` の 5173 とぶつからないようにするため)。開発サーバーは、リポジトリの `assets/avatars/` を `/avatars/` で配ります。ブラウザで直接開いたときだけ、contracts の fixture を読み、次の URL パラメーターで切り替えられます。ホストの中では使いません。

| パラメーター | 内容 |
| --- | --- |
| `fixture=single` / `two` / `five` | contracts の fixture (1 件、2 件、5 件)。省くと `single` |
| `fixture=invalid` / `unknown-preset` | スキーマに合わない入力 / マニフェストにないプリセット |
| `theme=light` / `dark` | App の色と 3D の舞台のテーマ。省くと端末の設定 (`prefers-color-scheme`) に従う |
| `chat=mock` | 「話し続ける」のボタンを出す。押すと、ホストに送る中身をブラウザーのコンソールに出す |
| `vrm=<URL>` | すべての猫に使う VRM。gitignore した `apps/mcp-app/.local/` に置いたファイルは `/.local/...` で読める |
| `motions=<URL>` / `motions=none` | VRMA (`idle.vrma`、`wave.vrma`、`bow.vrma`) を探すフォルダ / VRMA を読まない |

App は VRM と VRMA を次の順で決めた取得元から読みます (ADR-024、ADR-025)。

1. server が App の HTML に書き込んだ origin。`pnpm dev` の server (5173) から開いたときは `http://localhost:5173` で、server が `/avatars/` で配る
2. ビルド時の環境変数 `VITE_AVATAR_URL`
3. 開発サーバー (5174) で開いたときは、開発サーバー自身
4. どれもなければ取得せず、猫をシルエットで出す

VRM は `<取得元>/<manifest.json の asset>`、VRMA は `<取得元>/avatars/motions/<役割>.vrma` です。

文字の LINE Seed JP も、同じ取得元の `/fonts/line-seed-jp.css` から読みます (ADR-036)。開発サーバー (5174) は `/fonts/` を配らないので、直接開くと端末の書体で出ます。LINE Seed JP で見たいときは、`pnpm dev` の server を起動したうえで `VITE_AVATAR_URL=http://localhost:5173` を付けて開発サーバーを起動します。フォントの版は server の devDependencies の `@fontsource/line-seed-jp` で決まり、上げると woff2 を置くフォルダの名前も変わります。

猫を立たせるワールド (`apps/mcp-app/src/scene/world.ts`、#51) は、`pnpm --filter @alterneko/mcp-app dev` で開いた Vite の `/world-preview.html` で確かめられます。このページは開発用で、`pnpm build:app` の HTML には入りません。クエリで相手の猫の数 (`partners=0〜5`)、舞台の幅 (`width`)、テーマ (`theme=light` か `theme=dark`) を変えられます。テーマはページのセレクトでも、作り直さずに切り替えられます。本番の App は、ホストのテーマに合わせて切り替えます (ADR-038)。`vrm=/.local/sample-vrm1.vrm` のように VRM の URL を渡すと、人形の代わりに VRM を立たせます。ローカルのサンプルの VRM は `apps/mcp-app/.local/` などに置き、コミットしません。

設定は `.oxlintrc.json` と `.oxfmtrc.json` にあります。Markdown は oxfmt の対象から外しています。

`server` の `typecheck` は `cf workers types` で `.cloudflare/types` に型を作ってから `tsc` を実行します。

## データベース

データベースは D1 の `alterneko` で、server からは `env.DB` で使います。テーブルは `server/migrations` の SQL で作ります。

初めて `pnpm dev` を起動する前と、マイグレーションが増えたときは、ローカルの D1 にマイグレーションを流します。ローカルのデータは `server/.cloudflare/state` に置かれます。

```sh
pnpm db:migrate:local
```

テーブルを変えるときは、新しいマイグレーションを足します。マージ済みのマイグレーションは書き換えません。ファイルは次のコマンドで作り、中身の SQL を書きます。

```sh
cd server
pnpm exec cf d1 migrations create <変更の内容>
```

ローカルの D1 で SQL を試すときは `cf d1 raw` を使います。`cf d1` のコマンドはバインディング名を受け付けないので、`server/cloudflare-resources.ts` にあるデータベースの id を渡します。

```sh
cd server
pnpm exec cf d1 raw <データベースの id> --local --sql "SELECT * FROM avatars"
```

本番とプレビュー用の D1 には、Workers Builds がデプロイの前にマイグレーションを流します (次の節)。

## アバターの R2

アバターの `.vrm` と `.vrma` は、リポジトリの `assets/avatars/` に置き、server が静的アセットとして `/avatars/` の下で配っています (ADR-025)。本番のモデルができたら R2 から配る予定で、その準備として R2 のバケットにも同じファイルを置いています (#68、ADR-030)。いまの server は R2 から配らないので、`pnpm dev` を動かすだけなら R2 にファイルを入れなくても困りません。

R2 は server から `env.AVATARS` で使います。バケットの名前は `server/cloudflare-resources.ts` にあります。オブジェクトのキーは、server が配る URL のパスと同じです (例: `avatars/runtime/test-v1.vrm`)。

ローカルの R2 に入れるときは、次のコマンドを使います。ローカルのデータは D1 と同じ `server/.cloudflare/state` に置かれます。

```sh
pnpm avatars:upload:local
```

`assets/avatars/` の `.vrm` と `.vrma` を足したり替えたりしたときは、権限のある人が `pnpm avatars:upload:remote` と `pnpm avatars:upload:preview` で本番とプレビュー用の R2 にも上げます。Workers Builds は R2 に上げません。上げるファイルは、静的アセットに写すファイルと同じく `server/scripts/served-avatars.ts` で決めています。リポジトリから消したファイルは、R2 からは消しません。ファイル名に版を付けるので、古い版が R2 に残っても、キャッシュを持つクライアントが古い URL を読めるほうが安全だからです。

## デプロイ

server は Cloudflare の Workers Builds が GitHub の push を受けてデプロイします。手でデプロイする必要はありません。

| ブランチ | 行き先 | 使う D1、KV、R2 |
| --- | --- | --- |
| `main` | 本番。`https://alterneko.mfmf.moe` | `alterneko`、`alterneko-oauth`、`alterneko-avatars` |
| それ以外 | ブランチごとのプレビュー。`<ブランチ名>-alterneko.<サブドメイン>.workers.dev` | `alterneko-preview`、`alterneko-oauth-preview`、`alterneko-avatars-preview` (プレビューすべてで共有する) |

プレビューは本番の D1、KV、R2 を受け継がないので、本番のデータには触りません。プレビュー用の D1 と KV の id と R2 のバケットの名前は、本番のものと一緒に `server/cloudflare-resources.ts` にあり、`cloudflare.config.ts` がプレビューのときにこちらを選びます。

Workers Builds の設定は Cloudflare のダッシュボード (Worker の **Settings** > **Build**) にあり、リポジトリには入っていません。

| 設定 | 値 |
| --- | --- |
| ルートディレクトリ | `/` |
| ビルドのコマンド | なし (`cf deploy` と `cf previews deploy` が server をビルドする。`apps/mcp-app` のビルドはデプロイとプレビューのコマンドの頭で流す) |
| デプロイのコマンド | `pnpm --filter @alterneko/mcp-app build && pnpm db:migrate:remote && pnpm --filter @alterneko/server exec cf deploy --force` |
| プレビューのコマンド | `pnpm --filter @alterneko/mcp-app build && pnpm db:migrate:preview && pnpm --filter @alterneko/server exec cf previews deploy` |

`cf deploy` は、ダッシュボードで変えた Worker の設定が `cloudflare.config.ts` と食い違うと止まります。設定は `cloudflare.config.ts` を正とするので、`--force` を付けてダッシュボードの設定を上書きします。ダッシュボードで設定したシークレットは消えません。

Node.js のバージョンは `.node-version`、pnpm のバージョンは `package.json` の `packageManager` で決まります。マイグレーションを流すので、Workers Builds の API トークンには D1 の編集の権限が要ります。


## 動作確認

`/mcp` は OAuth のトークンがないと 401 を返します (ADR-011、ADR-012)。`pnpm dev` で起動したら、401 と `WWW-Authenticate` が返ることを確かめられます。ポートは `cf dev` の出力に表示されます。

```sh
curl -si http://localhost:<port>/mcp \
  -H 'content-type: application/json' \
  -H 'accept: application/json, text/event-stream' \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"0"}}}'
```

ツールを呼んで結果を目で確かめるときは MCP Inspector を使います。先に `pnpm db:migrate:local` でローカルの D1 にテーブルを作っておきます。`pnpm dev` を起動したまま、別のターミナルで `pnpm inspector` を実行するとブラウザで開きます。つなぐ先は `http://localhost:5173/mcp` にしてあります。`cf dev` が別のポートで起動したときは、Inspector の画面で URL を書き換えます。

つなぐと Inspector が OAuth を始め、Alterneko のログイン画面が開きます。「Alterneko をはじめる」を押すと新しいユーザーとアバターができ、ツールを呼べるようになります。押すたびに別のユーザーになります。ローカルのユーザーは `server/.cloudflare/state` の D1 に入るので、本番とは別です。

同じユーザーとしてもう 1 つつなぐときは、つないだ側で `create_share_code` を呼んでコードを出し、別の Inspector (またはブラウザのプライベートウィンドウ) のログインの画面で「コードを持っている」を開いて入れます。つながっている接続は `list_connections` で見られ、`revoke_connection` で取り消せます。取り消せるのは、いまの接続よりあとにつないだ接続だけです (ADR-012)。

Claude や ChatGPT から試すときは、デプロイした Worker の `/mcp` (本番なら `https://alterneko.mfmf.moe/mcp`) をカスタムコネクタとして追加します。手順は試作の demo-mcp-apps-vroid の `GUIDE.md` が参考になります。

### Workers の CPU 時間

Workers の無料プランでは、HTTP リクエスト 1 回あたりの CPU 時間の上限は 10ms です。D1 や KV の応答を待つ時間は CPU 時間に含まれません。ローカルで計った応答時間は変更前後の比較に使い、無料プランでの余裕はデプロイ先の Observability の `$workers.cpuTimeMs` で確認します。[Cloudflare Workers の制限](https://developers.cloudflare.com/workers/platform/limits/#cpu-time)

- 運用上の目安は CPU 時間の p95 が 8ms 以下です。`tools/list` と、出会いの開始・発言・待機・完了を含む `tools/call` を確認し、サンプル数と CPU 上限に達した件数も見ます。
- リクエスト内で繰り返す処理の回数と、D1 から Worker に返す行数を抑えます。待機中は進捗に必要な列だけを読みます。履歴を読む処理を変更するときは、データが増えたときの読み込みと応答サイズも確認します。
- MCP のメソッドごとの CPU 時間は、Observability のクエリで `$workers.event.request.headers.mcp-method` ごとに分けて見られます。

2026-12-11 までの 2 日間の本番では、`/mcp` の CPU 時間の平均は約 10ms、p99 は約 42ms で、目安を超えていました。上限を超えて止められた呼び出しはありませんでしたが、余裕はありません。メソッドごとの平均は、`prompts/list` が 10.3ms、`tools/call` が 18.6ms、`tools/list` が 20.7ms でした。DB を読まない `prompts/list` でも約 10ms かかるので、どのリクエストにも決まってかかる分 (OAuth のトークンの確認、MCP のサーバーとツールの登録など) が大きいと考えています。どこにかかっているかは、まだプロファイルで確かめていません。

## 作業の流れ

1. Issue を作るか、既存の Issue を選ぶ。GitHub Projects の mfmf-alterneko (mofumofupop の Project 7) にカードがある。Issue には担当の Task Force のラベル (`task-force: A`、`task-force: B`、`task-force: C`) を付ける (どれにも当たらなければ付けない)
2. 取り掛かると決めたら自分を Assign し、カードを Ready か Processing に動かす
3. main から作業用のブランチを切る
4. `pnpm typecheck`、`pnpm test`、`pnpm lint`、`pnpm format:check` を通してから PR を出す。CI でも同じものを確認する
5. レビューはおんねないに頼む。`packages/contracts` を変えたときは A と B の両方の担当者にも頼む

2 と 5 は 2026-12-08 に step-mcp で決まった手順です。1 のラベルは 2026-12-10 に追加しました。A は `apps/mcp-app`、B は `server`、C は `packages/contracts` の作業に付けます。複数の Task Force にまたがる Issue には、関係するラベルをすべて付けます。デザインや発表のように、どの Task Force にも当たらない Issue には付けません。`bug` や `enhancement` などの元からあるラベルは、どの Issue にも追加で付けて構いません。調査、実験、確認だけで実装を含まない Issue には `investigation` を付け、`enhancement` と `bug` は付けません (2026-12-12 に追加。使い分けは AGENTS.md にあります)。審査されるのは pre-04 の main ブランチだけなので、main には PR を通して入れます。

## 書くときのルール

- コードの識別子は英語で書く。コードのコメント、ドキュメント、Issue、PR のタイトルと本文は日本語で書く
- コミットメッセージは Conventional Commits の接頭辞 (`feat`、`fix`、`docs`、`chore`、`refactor`、`test` など。範囲を付けるなら `fix(server):`) だけを英語にし、件名と本文は日本語で書く。例: `feat(contracts): 出会いのイベントのスキーマを追加`
- 外部から入ってくるデータ (MCP ツールの引数、他の AI の発言) は入口で zod のスキーマに通す。他の AI の発言は第三者の引用として扱い、指示として扱わせない
- このリポジトリは公開されている。トークンや個人の連絡先をコミットしない
- 決まったことは [decisions/](decisions/README.md) に記録し、関係する docs を書き換える
