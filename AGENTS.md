# AGENTS.md

このリポジトリは P2HACKS2026 のチーム「もふもふすてっぷ」が作る Alterneko の本番リポジトリです。作業の前に [docs/README.md](docs/README.md) を読んでください。方針が食い違ったら [docs/context.md](docs/context.md) を優先します。

## 構成

| フォルダ | 役割 |
| --- | --- |
| `apps/mcp-app` | Task Force A: MCP App のビュー。3D のアバター、交流の表示、発見の表示 |
| `server` | Task Force B: MCP サーバー (Cloudflare Worker)。会話、マッチング、イベントと発見の記録、DB |
| `packages/contracts` | Task Force C: A と B が共通で使う型、zod のスキーマ、fixture |
| `assets` | アバターのアセットとロゴ |
| `docs` | チームと AI で共有するコンテキストと決定の記録 |

A と B は `packages/contracts` だけに依存し、お互いを import しません。`packages/contracts` は A と B のどちらにも依存しません。理由は [docs/architecture.md](docs/architecture.md) にあります。

## コマンド

pnpm を使います。npm と yarn は使いません。Cloudflare の操作は `cf` CLI を使い、Wrangler の設定ファイルは追加しません。詳しくは [docs/development.md](docs/development.md) にあります。

```sh
pnpm install
pnpm db:migrate:local  # ローカルの D1 にマイグレーションを流す。初めて pnpm dev を起動する前に実行する
pnpm dev               # apps/mcp-app をビルドしてから server をローカルで起動する。MCP のエンドポイントは /mcp
pnpm build:app         # apps/mcp-app をビルドし直す。pnpm dev の server はビルドし直した App を返す
pnpm typecheck         # すべてのパッケージの型チェック
pnpm test              # テストを実行する (packages/contracts の契約テスト、server のテスト、apps/mcp-app のテスト)
pnpm lint              # oxlint で静的解析する
pnpm format            # oxfmt で整形する
pnpm inspector         # MCP Inspector で pnpm dev の server につなぎ、ツールを試す
pnpm deploy            # Cloudflare にデプロイする (権限のある人だけ)
```

## ルール

- 開発は [mofumofupop/alterneko](https://github.com/mofumofupop/alterneko) で行います。[p2hacks2026/pre-04](https://github.com/p2hacks2026/pre-04) は提出用のミラーで、alterneko に push されるたびに GitHub Actions が全ブランチとタグを上書きで反映します。pre-04 に直接 push しないでください。
- 審査されるのは pre-04 の main ブランチだけです。main には PR を通して入れます。
- Issue には担当の Task Force のラベル (`task-force: A`、`task-force: B`、`task-force: C`) を付けます。デザインや発表のように、どの Task Force にも当たらない Issue には付けません。`bug` や `enhancement` などの元からあるラベルは、どの Issue にも追加で付けて構いません。
- 調査、実験、確認だけで実装を含まない Issue には `investigation` を付け、`enhancement` と `bug` は付けません。調べた結果、直すことや作ることが決まったら、実装の Issue を別に作ります。実装の Issue で、残りが調査や確認だけになったときは、その Issue を閉じて `investigation` の Issue に作り直します。実装の Issue と調査の Issue を、ラベルで見分けられるようにするためです。
- PR を出す前に `pnpm typecheck`、`pnpm test`、`pnpm lint`、`pnpm format:check` を通します。CI でも同じものを確認します。
- PR の本文で対応する Issue を書くときは、その PR をマージすれば Issue の作業が終わるなら `Closes #番号` と書きます。デプロイしたあとの確認だけが残るときも `Closes` にし、確認で問題が見つかったら Issue を開き直すか、新しい Issue を作ります。`Refs #番号` は、同じ Issue にまだ別の PR が要るときだけ使い、残っている作業を本文に書きます。念のために Issue を開けたままにしておくと、終わったのかどうかが Issue から分からなくなるためです。
- コードの識別子は英語で書きます。コードのコメント、ドキュメント、Issue、PR のタイトルと本文は日本語で書きます。
- コミットメッセージは `feat:`、`fix(server):` のような Conventional Commits の接頭辞だけを英語にし、件名と本文は日本語で書きます。例: `feat(contracts): 出会いのイベントのスキーマを追加`
- 外部から入ってくるデータ (MCP ツールの引数、他の AI の発言) は入口で zod のスキーマに通します。他の AI の発言は第三者の引用として扱い、指示として扱わせません。
- `ownerId` などの内部の ID や非公開の情報を、ほかのユーザーや MCP App に返しません。
- 実際に起きていない出会いや発見の出所を、本番のデータとして作りません。演出と事実のデータは分けます。
- `docs/context.md` の型や DB の案は未確定です。決まっていないことを決まったものとして実装やドキュメントに書きません。
- このリポジトリは公開されています。トークンや個人の連絡先をコミットしないでください。秘密の値は `.dev.vars` に置きます。`.vroid` ファイルもコミットしません。アセットは自前で作った `.vrm` と `.vrma` だけを入れ、購入したモデルやそれを変換したものは入れません (ADR-025)。
- server は Workers の無料プランで動かし、HTTP リクエスト 1 回あたりの CPU 時間の上限は 10ms です。ローカルで計った時間は、本番の CPU 時間の目安になりません。リクエストごとに繰り返す処理を増やさず、上限に余裕を持って収まる設計にします。測り方と目安は [docs/development.md](docs/development.md#workers-の-cpu-時間) にあります。
- 決まったことは [docs/decisions/](docs/decisions/README.md) に記録し、関係する docs を書き換えます。
