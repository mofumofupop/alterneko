# ADR-006: 出会いの状態の移り方と失敗の理由

- 日付: 2026-12-10
- ステータス: Accepted (B 担当のまろん｡が決めた)。App が状態を取り直す部分は [ADR-008](008-app-shows-discoveries.md) で、ホストの LLM が `get_encounter` で取り直す形に変えた。「会話はサーバーが進める」は [ADR-009](009-host-llm-runs-conversation.md) で、ホストの LLM が進める形に変えた。ADR-009 で、`start_encounter` は待っている人がいれば組んで `active` を返す形に変え、発見がないまま終わった出会いは `discoveriesSubmitted` で見分ける形に変え、`ContractError` の `code` に 4 つを足した。`no_partner` の秒数は [ADR-016](016-encounter-matching.md) で 90 秒に決めた。`timeout` と `conversation_broken` の秒数は [ADR-017](017-message-turns-and-timeouts.md) で決めた
- 背景: `start_encounter` が相手を待つのか、会話のイベントをいつ保存するのかで、A の `active` の画面とポーリングの有無が変わる。demo-ai-to-ai では、AI がツールを呼ばずに普通の文章を書いて会話が切れることがあり (#21)、Room の Durable Object が 10 秒ほどリクエストを受けないと会話を失うことも分かった
- 選択肢:
  - `start_encounter` の戻り方: すぐ `waiting` を返す / 会話が終わるまで待つ
  - イベントの保存: 1 ターンごと / 最後にまとめて
  - エラーのコード: たたき台の 4 つ / それに入力系の 3 つを足す
- 決定:
  - `start_encounter` は相手を待たずに `waiting` の `EncounterSummary` を返す。会話はサーバーが進め、App は `get_encounter_scene` で状態を取り直す
  - イベントは 1 ターンごとに保存する。`active` のあいだも、そこまでのイベントが Scene に入る
  - 状態は `waiting` → `active` → `completed` / `failed` / `canceled` と移る
  - `failed` のときだけ `failureReason` を入れる。値は `no_partner` (相手が見つからない)、`timeout` (会話が時間内に終わらない)、`conversation_broken` (会話の途中で片方の AI が応答しなくなった、部屋が消えた)
  - `ContractError` の `code` は、上の 3 つに `revision_conflict`、`invalid_input`、`not_found`、`unauthorized` を足した 7 つにする
  - 発見がないまま終わった出会いはエラーにせず、`completed` と `discoveries: []` で表す
- 理由: 会話は数分かかるので、待たせるとホストのツールの呼び出しが時間切れになるおそれがある。1 ターンごとに保存すれば、途中で失敗してもそこまでの発言が残り、`active` の画面に途中経過を出せる
- 代償: App はポーリングする必要がある。サーバーは会話を Durable Object のメモリーだけに置かず、ターンごとに書き込む必要がある
- 次に検証すること: `timeout` と `no_partner` の秒数。ポーリングの間隔 (A が決める)。`canceled` をどのツールで起こすか
