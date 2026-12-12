# ADR-008: App は出会いが終わってから発見の一覧だけを見せる

- 日付: 2026-12-10
- ステータス: Accepted (App の見せ方は A 担当の usamimi39 が決め、B に任された点は B 担当のまろん｡が決めた)。[ADR-009](009-host-llm-runs-conversation.md) で、ツールの一覧に `send_encounter_message` と `submit_discoveries` を足した。[ADR-035](035-continue-discovery-in-chat.md) で、App がツールではない `updateModelContext` と `sendMessage` でホストに発見を渡すことにした
- 背景: ADR-005 と ADR-006 では、App が `get_encounter_scene` で出会いを取り直して再生することになっていた。A が UX を決め、App は出会いを再生せず、終わったあとに発見をまとめて見せるためだけに開くことにした (PR #1 の usamimi39 のレビュー)。App を開かないあいだに出会いの終わりを知る方法と、ご主人との関連性をだれが書くかを決める必要があった
- 選択肢:
  - `EncounterScene`: contracts から消す / P2 の再生のために残す
  - 発見の `whyRelevant`: やめる / ホストの LLM へのヒントとして残す
  - ホストの LLM が書いた関連性: 保存しない / 閲覧者本人のデータとして保存する
  - ホストの LLM が状態を取り直す間隔: 5 秒 / 10 秒 / 30 秒
- 決定:
  - App は `waiting` と `active` のあいだは開かない。ホストの LLM がテキストで進み具合を伝える
  - 出会いが終わると、ホストの LLM が `get_discoveries` で発見を取り、それぞれがご主人にどう関係するかを書いて `show_discoveries` に渡す。サーバーは渡された発見が閲覧者のものかを確かめ、発見の内容と相手の外見を合わせた `DiscoveryCollection` を返す。App はこの結果だけを読む。閲覧者本人の外見 (`viewerAvatar`) もこの結果に入れる (#30、[ADR-015](015-app-welcome-home.md))。本人の外見は呼んだ時点のもの、相手の外見は出会ったときのもの ([ADR-018](018-partner-appearance-at-encounter.md))
  - 発見が 0 件のとき、`failed` と `canceled` のときは App を開かない。ホストの LLM がテキストで伝える
  - 外見はマニフェストに並べた名前付きのプリセット 1 つで表す。ホストの LLM は `label` を読んで選ぶ。App には外見を変える UI を置かない
  - App はどのツールも呼ばない。すべてのツールの `_meta.ui.visibility` を `["model"]` にする
  - `EncounterScene` と `WorldEvent` は A と B が共通で使うデータではなくなったので、contracts から消す。会話のイベントの形は B がサーバーの中で決める
  - `whyRelevant` はやめる。関連性を書くのはホストの LLM だけにする
  - ホストの LLM が書いた関連性は、閲覧者本人だけが読めるデータとして保存する。出所の相手には渡さない
  - `get_encounter` の説明と結果のテキストに、10 秒ほど待ってから呼び直すよう書く。[ADR-027](027-server-side-conversation-guards.md) で、サーバーが最長 25 秒待ってから返し、ホストはすぐ呼び直す形に置き換えた

| ツール | 引数 | 結果 ([ADR-023](023-text-only-tool-results.md) からは、`show_discoveries` と、[ADR-041](041-avatar-preview-in-app.md) の `preview_avatar` 以外は `content` の 1 行目の JSON) |
| --- | --- | --- |
| `get_avatar_options` | なし | `AvatarOptions` (プリセットの `id` と `label`) |
| `get_my_avatar` | なし | `MyAvatar` |
| `update_avatar` | `{ presetId, expectedRevision }` | `MyAvatar` |
| `start_encounter` | なし | `EncounterSummary` |
| `get_encounter` | `{ encounterId }` | `EncounterSummary` |
| `get_discoveries` | `{ encounterId? }` | `DiscoveryReport` |
| `show_discoveries` | `{ items: [{ discoveryId, relevance }] }` | `DiscoveryCollection` |
| `preview_avatar` ([ADR-041](041-avatar-preview-in-app.md) で追加) | `{ parts? }` | `AvatarPreview` (`structuredContent`、App を開く) |

- 理由: ご主人の文脈を一番知っているのはホストの LLM なので、関連性はそちらに任せる。App が引数を直接読まず、サーバーが検証して組み立てた結果だけを読めば、ほかの人の発見を引数で指定して見ることができない。App を開くのを発見があるときだけにすれば、App は発見の表示だけに集中できる。[ADR-041](041-avatar-preview-in-app.md) で、保存前の配色を見せる `preview_avatar` も App を開くように更新した
- 代償: 出会いを再生する P2 では、Scene の形を決め直す必要がある。ホストの LLM が `get_encounter` を呼び直すたびにトークンを使う。関連性は AI の解釈なので、発見の事実 (`content` と `sourceAvatar`) とは別のフィールドにし、A も分けて表示する
- 次に検証すること: 本物のホストで、ホストの LLM が 10 秒おきに `get_encounter` を呼び直すか。`show_discoveries` の App のリソース (`ui://alterneko/discoveries`) は A が `apps/mcp-app` でビルドして用意する

この ADR で、ADR-002 は Superseded になる。ADR-004 のマニフェストの形、ADR-005 のツールの一覧、ADR-006 の「App が取り直す」部分、ADR-007 の `whyRelevant` と `act` の部分は、この ADR で置き換える。
