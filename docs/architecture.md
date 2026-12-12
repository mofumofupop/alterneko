# 構成

context.md の 3-3 の構成案に合わせて、リポジトリを Task Force A / B / C に分けています。context.md が書かれた時点では既存のリポジトリを流用する前提でしたが、本番はこのリポジトリに新しく作るので、案のフォルダをそのまま作りました。

```text
.
├── apps/mcp-app/          # A: MCP App (ビュー)
│   └── src/
│       ├── avatar/        # VRM の読み込み、表情、プリセットの反映
│       ├── scene/         # 2 体の表示、イベントに合わせた演出
│       ├── discovery/     # 発見の表示、出所をたどる UI
│       ├── tools/         # MCP App とホストの橋渡し
│       └── mocks/         # contracts の fixture を読み込むだけ
├── server/                # B: MCP サーバー (Cloudflare Worker)
│   ├── migrations/        # D1 のマイグレーション
│   └── src/
│       ├── mcp/           # MCP サーバーの組み立て、ツールで共通に使うもの
│       ├── identity/      # 所有者の認証、アバターのツール
│       ├── encounters/    # 出会いのセッション、発言のイベント、出会いのツール
│       ├── discoveries/   # 発見の候補の抽出と提示、発見のツール
│       ├── board/         # 掲示板の文、見本、掲示板のツール (ADR-033)
│       └── db/            # DB の読み書き
├── packages/contracts/    # C: 型の正本
│   ├── src/
│   ├── fixtures/
│   └── tests/
├── assets/
│   ├── avatars/           # source/ (.vroid、コミットしない)、runtime/ (.vrm)、motions/ (.vrma)。server が /avatars/ で配る (ADR-025)
│   └── brand/             # ロゴなど
└── docs/
```

## 依存の向き

A と B は C だけに依存します。C はどちらにも依存しません (context.md 3-2)。

```text
apps/mcp-app ──→ packages/contracts ←── server
```

- A は B の内部実装を import しない
- B は A の 3D コンポーネントを import しない
- C は A や B の実装を import しない

C で共有してよいのは、DTO、zod のスキーマ、列挙値、ID の形式、バージョン、fixture、エラー型です。DB の接続、ORM のモデル、Three.js の型、UI の内部状態、LLM のプロンプト文字列は共有しません。

MCP App のビューは、`apps/mcp-app` でビルドした 1 つの HTML を `server` が MCP のリソース (`ui://alterneko/discoveries`) として返します。試作の demo-mcp-apps-vroid と同じ形です。`server` はビルドした `apps/mcp-app/dist/index.html` を Vite の `?raw` で読み込み、Worker に埋め込みます ([ADR-020](decisions/020-embed-app-html.md))。読み込むのはビルドした HTML だけで、A のコードは import しません。

## Task Force

2026-12-09 のホワイトボード (step-wb IMG_5413、IMG_2634) と context.md の 0 から写しました。

| | A: Avatar & Experience | B: Conversation & World | C: Shared Contracts & Storage boundary |
| --- | --- | --- | --- |
| フォルダ | `apps/mcp-app` | `server` | `packages/contracts` |
| 目標 | モックデータで Alterneko の体験が完成する | 3D 画面の UI がなくても、AI 間の会話から正しい構造化データを返せる | A と B が相手の実装を待たずに進められる |
| やること | VRoid Studio 対応の共通素体を作る / 3D モデルの表示、移動、表情の制御 / プリセット切り替え UI (アバターのカスタム) / MCP App 内での交流空間 / 発見の表示と、次への導線 | 既存の MCP 会話ロジックとプロンプトの改善 / アバターとユーザーの紐付け / イベントの生成と記録 / 発見の抽出とソースの保存 / それぞれの API の実装 / 永続的なデータの DB 設計 | ID、データ型、公開情報、イベント、発見、表示用 DTO、バージョン、権限と保存のルール |
| 完了条件 | だれかに出会い、情報を交換し、発見を持ち帰る体験を作る | 3D 画面がなくても Alterneko 同士が交流し、スキーマに適合したイベントと発見のデータを取得できる | A と B が共同で決める |
| 相手がなくても動かす方法 | C で決めた固定の JSON fixture | C の zod の検証と契約テスト | |

C は「DB 担当に任せる作業」ではなく、全員で最初に設計します (context.md 0)。

## 技術スタック

決まっているもの:

- Cloudflare Workers。操作は `cf` CLI と `@cloudflare/vite-plugin` で行い、Wrangler の設定ファイルは置かない
- Hono、`@modelcontextprotocol/server` と `@modelcontextprotocol/hono`
- zod (`zod/v4`)
- Vite と `vite-plugin-singlefile` (MCP App のビューを 1 つの HTML にする)
- MCP App: three.js、`@pixiv/three-vrm`、`@pixiv/three-vrm-animation` (動きは VRMA)、`@modelcontextprotocol/ext-apps` (ADR-024。画面を vanilla TypeScript で書くことはレビュー中)。猫は宙に浮いた円形のステージのワールド (ADR-029) に立たせる
- pnpm workspaces、TypeScript 7、oxlint、oxfmt
- 保存先: D1 (ADR-010)。OAuth のトークンとグラントは KV
- 認証: `@cloudflare/workers-oauth-provider` の OAuth。ログインでは何も入力させず、ほかの端末との共有はチャットで出す使い捨てのコードで行う (ADR-011、ADR-012)

候補 (未決):

- Durable Objects。context.md 9-2 では、リアルタイム性が本当に必要なときだけ使う方針

## 未決のこと

context.md の 6、9-3、10 と、2026-12-09 に times-marron に投稿されたたたき台から、構成に関わるものを抜き出しました。

- C: ID と公開範囲 (`ownerId` と `avatarId` の分け方)、プリセットとアセットの対応、`EncounterScene` の確定 JSON、会話の保存先とデータの保持期間
- B: マッチングの方法、メモリーをどこまで相手に出すか (会話の進め方、会話を終える条件、demo-ai-to-ai#21 への対策の方針は [ADR-009](decisions/009-host-llm-runs-conversation.md) で決めた)
- A: 発見の見せ方、カスタマイズをどこまで最初の版に入れるか、複数アバターの同時表示とホストごとの互換性
