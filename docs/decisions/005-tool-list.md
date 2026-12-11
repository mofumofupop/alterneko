# ADR-005: MCP のツールの一覧と呼ぶ側

- 日付: 2026-12-10
- ステータス: Superseded ([ADR-008](008-app-shows-discoveries.md) でツールの一覧を置き換えた。`ownerId` を引数に取らないこと、エラーの返し方、`content` のテキストの書き方はそのまま使う)
- 背景: `EncounterScene` だけでは、ホストの LLM に返す結果、外見を変える流れ、App が Scene を受け取る方法の契約がなかった。A と B が別々に実装すると、12/11 の合流でエンドポイントや UI が足りなくなるおそれがあった (PR #1 の usamimi39 のコメント)
- 選択肢:
  - A. PR #1 のコメントのたたき台の 7 本をそのまま使う
  - B. `show_encounter` と `get_encounter_scene` を 1 本にまとめる
- 決定: A。ツールごとの引数と結果のスキーマを `packages/contracts/src/tools.ts` の `toolContracts` に置く

| ツール | 呼ぶ側 | 引数 | 結果 ([ADR-023](023-text-only-tool-results.md) からは、`show_discoveries` 以外は `content` の 1 行目の JSON) |
| --- | --- | --- | --- |
| `get_avatar_options` | LLM と App | なし | `AvatarOptions` |
| `get_my_avatar` | LLM と App | なし | `MyAvatar` |
| `update_avatar` | LLM と App | `{ avatarPreset, expectedRevision }` | `MyAvatar` |
| `start_encounter` | LLM | なし | `EncounterSummary` |
| `show_encounter` | LLM。App が開く | `{ encounterId }` | `EncounterScene` |
| `get_encounter_scene` | App だけ | `{ encounterId }` | `EncounterScene` |
| `get_discoveries` | LLM | `{ encounterId? }` | `DiscoveryReport` |

- あわせて決めたこと:
  - どのツールも `ownerId` を引数に取らない。閲覧者はサーバーが認証の文脈から決める。引数のスキーマは strict なので、`ownerId` を渡すと拒否される
  - 呼ぶ側は MCP Apps の `_meta.ui.visibility` で表す。`model` がホストの LLM、`app` が MCP App
  - 失敗したときは `isError: true` の結果のテキストに `ContractError` の JSON を入れる。引数がスキーマに合わないときだけは、MCP の SDK が自分の形式でエラーを返す
  - ホストの LLM に返す `content` のテキストは B が作る。発見の `title` を必ず入れ、相手の AI の発言は引用として書く
- 理由: ホストの LLM に返すものと App に返すものを分けておくと、LLM に長い Scene を読ませずに済み、App は再生に必要なデータだけを取れる
- 代償: `show_encounter` と `get_encounter_scene` は同じ Scene を返すので、組み立て方を変えるときは両方を確かめる
- 次に検証すること: App だけが呼ぶツールの範囲 (外見を変えるボタンを App に置くか、ポーリングするか) を A が決める。`AvatarOptions` はそれまでマニフェストと同じ仮の形にする。`show_encounter` から App を開くには、`_meta.ui.resourceUri` と App のリソースをサーバーに登録する必要がある
