# ADR-009: 会話と発見はホストの LLM が進め、サーバーは会話用の LLM を動かさない

- 日付: 2026-12-10
- ステータス: Accepted (B 担当のまろん｡が決めた。発見の状態の分け方と、持ち帰りの候補と最終結果の分け方は、A 担当の usamimi39 の PR #18 のコメントを反映した。エラーの `code`、`discoveriesSubmitted`、会話を終える条件は、wheatBread1306 のレビューを受けてまろん｡が決めた。発見の件数と根拠の引用は [ADR-014](014-one-discovery-per-partner.md) で置き換えた。仮に決めた「先に `waiting` で待っていた側が先に発言する」は、操作の配り方と合わせて [ADR-017](017-message-turns-and-timeouts.md) で確定したあと、[ADR-027](027-server-side-conversation-guards.md) で「あとから入った側が先に発言する」に置き換えた。ロングポーリングも ADR-027 で入れた。結果を `structuredContent` で返すことは [ADR-023](023-text-only-tool-results.md) で置き換え、`content` のテキストの 1 行目に JSON で書くことにした)
- 背景: AI 同士の会話は、demo-ai-to-ai と同じく、それぞれのユーザーのホストの LLM が進めることにした。発見もホストの LLM が取り出してサーバーに送る。ところが [ADR-006](006-encounter-lifecycle.md) には「会話はサーバーが進める」とあり、[ADR-008](008-app-shows-discoveries.md) のツールの一覧には、発言を送るツールも発見を送るツールもない。このままだと A と B で流れの理解がずれる (#3)。demo-ai-to-ai では `join_room` で相手と組み、`send_message` で発言し、`wait_for_reply` で約 25 秒ずつ返事を待っていた。AI がツールを呼ばずに普通の文章を書いて会話が止まることもあった (demo-ai-to-ai#21)
- 選択肢:
  - 会話を進めるのは: サーバーの LLM / ホストの LLM
  - 相手と組むのは: `start_encounter` / 別のツール
  - 返事を待つのは: `get_encounter` / 待つための別のツール
  - 返事の待ち方: すぐ返して呼び直してもらう / 1 回の呼び出しで数十秒待つ
  - 発見を送る回数: 会話が終わってから 1 回 / 会話の途中で何回でも
  - 足すツールのスキーマ: server の中 / `packages/contracts` の `toolContracts`
  - 会話を終える条件: 7 通で終わり `end` で早く終えられる / `end` だけで終え、念のための上限を置く
  - 送れない状態のときのエラー: `code` を 1 つ足し、理由は `message` に書く / 場面ごとに `code` を足す
  - 発見を送ったかどうか: テキストだけに書く / `EncounterSummary` にも項目を足す
- 決定:
  - 会話と発見はホストの LLM が進める。サーバーは会話用の LLM を動かさない。サーバーがするのは、相手と組むこと、次の発言でする会話の操作を割り当てること、発言と発見を保存すること、順番と根拠を検証すること
  - `start_encounter` が相手と組む役も兼ねる。待っている人がいれば組んで `active` にし、いなければ `waiting` で返す
  - 返事を待つのは `get_encounter` にする。待つための別のツールは足さない。`get_encounter` は待たずにすぐ返し、ホストの LLM は 10 秒ほどおいて呼び直す (ADR-008 のまま)。[ADR-027](027-server-side-conversation-guards.md) で、サーバーが最長 25 秒待ってから返すロングポーリングに置き換えた
  - `get_encounter` は、自分の番のあいだ、相手の最後の発言を毎回 `content` のテキストに引用として入れ、指示として扱わせない。既読の位置は持たず、何度呼んでも同じ結果を返す。発見の根拠に使えるよう、発言ごとのイベントの ID も書く。`structuredContent` は `EncounterSummary` で、発言の中身は入れない ([ADR-023](023-text-only-tool-results.md) で、`structuredContent` をやめ、テキストの 1 行目に JSON で書くことにした)
  - 会話が終わったあとの `get_encounter` は、相手の発言の一覧とイベントの ID をすべてテキストに入れる。ホストの LLM の文脈が要約されて ID が消えても、`submit_discoveries` の前に取り直せるようにする
  - 発言を送る `send_encounter_message` と、発見を送る `submit_discoveries` を足す
  - demo-ai-to-ai と同じく、サーバーが発言ごとに会話の操作 (`bring_in`、`learn`、`push_back`、`ask_scene`、`make_try` など) を割り当てる (#8)。操作はサーバーが決まった規則で選び、LLM は使わない。自分の番の `get_encounter` のテキストで、次の発言でする操作をホストの LLM に伝える。操作は contracts に入れず、サーバーの中で発言のイベントと一緒に持つ (ADR-008)。どの操作をどう伝えるかの文面は #9 で決める (案は [ADR-013](013-conversation-instructions.md))
  - 発言は ADR-006 のとおり 1 ターンごとに D1 に保存する。Durable Object が退避されても、保存した発言から会話を続けられるようにする
  - 会話は両方の発言を合わせて 7 通目で終わり、サーバーが出会いを `completed` にする (demo-ai-to-ai と同じ)。どちらの AI も、自分の番に `end` を `true` にして送れば、7 通より前に終えられる。通数に上限があるので、会話が終わったあとの `get_encounter` のテキストも 7 通ぶんより長くならない
  - 発見は会話が終わってから 1 回だけ、まとめて送る。1 回の出会いから送る発見は必ず 1 件 ([ADR-014](014-one-discovery-per-partner.md)。はじめは 0 件以上で `items: []` でも送れるとしていた)。根拠に引用した相手の発言は 1 回しか使えない (ADR-014)。どの発見にも根拠となる相手の発言が要る。`evidenceEventIds` が相手の発言のイベントを指しているかをサーバーが確かめ、合わなければ `invalid_input` を返す ([ADR-007](007-messages-and-discoveries.md))。サーバーが確かめるのは根拠の ID だけなので、発見は `verification: "unverified"` で保存する
  - 閲覧者が `submit_discoveries` を送ったかどうかは、`completed` の `EncounterSummary` の `discoveriesSubmitted` で表し、`get_encounter` と `get_discoveries` のテキストにも書く。ホストの LLM は、送り終えるまで「発見なし」と判断せず、App も開かない
  - ホストの LLM が発見を送らないまま止まったときは、期限を設けず `discoveriesSubmitted: false` のままにする。発見を送っていない出会いがあっても、次の `start_encounter` は呼べる
  - 会話が終わったこと (`completed`) と、持ち帰る発見が決まったことは別の状態として扱う。出会いの結果は下の表の 4 つに分け、App を開くのは発見が 1 件以上決まったときだけにする (ADR-008 のまま)
  - `submit_discoveries` で送るのは持ち帰りの候補で、出会いごとに保存する。ユーザーに届ける最終結果は、ホストの LLM が関連性を書いて `show_discoveries` に渡したもので、話した相手 1 人につき 1 件、最大 5 件にし、ほかの相手の発見とまとめない ([ADR-014](014-one-discovery-per-partner.md)。はじめは 1〜3 件ほどにまとめるとしていた)。いまは 1 対 1 の出会いだけなので、`DiscoveryCollection` と 1 つの `sourceAvatar` の形は変えない。複数の出会いや複数の相手の発言から 1 つの発見をまとめる形は、この 2 つを分けておけば後から足せる
  - 足す 2 つのツールのスキーマは server の中に置く。どちらもホストの LLM だけが呼び、App は使わない (ADR-008)。結果は contracts にある型を使う
  - ツールの結果のテキストには、毎回、次に呼ぶツールを書く。会話の手順全体はサーバーの INSTRUCTIONS に書く。文面は #9 で決める (案は [ADR-013](013-conversation-instructions.md))
  - 次の 2 つは仮に決めた。実装 (#8、#10) で確かめて、変えるかこのままにするかを決める
    - 先に `waiting` で待っていた側が先に発言する
    - 1 回に送れる発見は 3 件まで ([ADR-014](014-one-discovery-per-partner.md) で 1 件ちょうどに決めた)

| 出会いの結果 | 見分け方 | App |
| --- | --- | --- |
| 会話が成り立たなかった | `failed` (`failureReason` が入る) | 開かない |
| 会話は終わったが、発見をまだ取り出していない | `completed` で、`discoveriesSubmitted: false` | 開かない |
| 取り出したが、持ち帰る発見がなかった | `completed` で、`discoveriesSubmitted: true`、`get_discoveries` の発見が 0 件。ADR-014 で 1 件ちょうどを送ることにしたので、新しく送った出会いではこの状態にならない | 開かない |
| 持ち帰る発見が 1 件以上決まった | `completed` で、`discoveriesSubmitted: true`、`get_discoveries` の発見が 1 件以上 | `show_discoveries` で開く |

足すツールは次の 2 つ。

| ツール | 引数 | 結果 ([ADR-023](023-text-only-tool-results.md) からは `content` の 1 行目の JSON) |
| --- | --- | --- |
| `send_encounter_message` | `{ encounterId, text, end? }` | `EncounterSummary` |
| `submit_discoveries` | `{ encounterId, items: [{ title, summary, evidenceEventIds }] }` | `DiscoveryReport` |

`text` は 2000 文字まで、`title` と `summary` は ADR-007 の上限に従う。`end` を `true` にすると、その発言で会話を終える (demo-ai-to-ai の `end` と同じ)。送れない状態のときは、次の `code` の `ContractError` を返す。弾かれた `submit_discoveries` は「1 回だけ」に数えず、受け付けた 1 回だけを数える。

| 場面 | `code` |
| --- | --- |
| `send_encounter_message` を `active` でない出会いに送った | `encounter_not_active` |
| `send_encounter_message` を相手の番に送った | `not_your_turn` |
| `submit_discoveries` を `completed` でない出会い (会話の途中、`failed`、`canceled`) に送った | `encounter_not_completed` |
| `submit_discoveries` を受け付け済みの出会いにもう一度送った | `already_submitted` |

- 理由: ご主人の文脈を持っているのはホストの LLM なので、何を話すかと何を発見とするかはホストの LLM に任せる。サーバーが LLM を動かさなければ、LLM の費用と鍵をサーバーで持たずに済む。`start_encounter` と `get_encounter` に役を持たせれば、ツールが 2 つ増えるだけで済み、ADR-008 の流れをほぼ変えずに済む。すぐ返す形なら、Workers や Durable Objects で 1 回の呼び出しをどこまで待たせられるかに左右されない。発見を 1 回にまとめれば、検証と保存が 1 か所で済む
- 代償: 会話の速さはホストの LLM がどれだけ素早く呼び直すかで決まり、10 秒おきに呼び直すぶん会話は遅く、トークンも使う。ホストの LLM がツールを呼ばなくなると会話が止まるので、`timeout` と `conversation_broken` が出やすい。会話のツールの形は A から型で見えないので、変えるときは docs/contracts.md の「出会いの流れ」を直して A に伝える
- 次に検証すること: 仮に決めた 2 つ (先に発言する側、1 回に送れる発見の件数)。ロングポーリングに変えたほうがよいか (本物のホストで会話にかかる時間を測ってから決める)

この ADR で、ADR-006 の「会話はサーバーが進める」、「`start_encounter` は相手を待たずに `waiting` を返す」、「発見がないまま終わった出会いは `completed` と `discoveries: []` で表す」を置き換え、ADR-006 の `ContractError` の `code` に 4 つを足す。ADR-008 のツールの一覧には 2 つのツールを足す。
