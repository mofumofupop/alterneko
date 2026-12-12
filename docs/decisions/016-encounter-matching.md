# ADR-016: 相手との組み合わせは D1 だけで行い、相手を待つのは 90 秒までにする

- 日付: 2026-12-10
- ステータス: Accepted (B 担当のまろん｡が決めた)
- 背景: `start_encounter` で、待っている人がいれば組んで `active` にし、いなければ `waiting` で返す (ADR-009)。#7 では demo-ai-to-ai の Lobby (Durable Object) をもとにする案だった。demo-ai-to-ai では Room が会話をメモリーに持っていたので Durable Object が要ったが、Alterneko では出会いの状態も発言も D1 に置き (ADR-006、ADR-010)、ホストの LLM が 10 秒おきに `get_encounter` を呼び直す。相手が見つからないときに何秒で `no_partner` にするかと、進んでいる出会いがある人がもう一度 `start_encounter` を呼んだときの扱いも決まっていなかった (ADR-006 の「次に検証すること」)
- 選択肢:
  - 組み合わせ: D1 だけで組む / Lobby の Durable Object で組む
  - `no_partner` にするまでの秒数: 60 / 90 / 120 / 300
  - 進んでいる出会い (`waiting` か `active`) がある人の `start_encounter`: その出会いを返す / エラーにする / いくつでも作れる
- 決定:
  - 組み合わせは D1 だけで行う。`start_encounter` は 1 回の `batch` (1 つのトランザクション) で次を順に流す
    1. `waiting` のまま期限を過ぎた出会いを `failed` (`no_partner`) にする
    2. 閲覧者に進んでいる出会いがなければ、いちばん前から待っている `waiting` の出会いに seat 1 で入る
    3. seat 1 が入った `waiting` の出会いを `active` にする
    4. それでも閲覧者に進んでいる出会いがなければ、`waiting` の出会いを作り、seat 0 で入る
  - 相手が見つからないまま 90 秒たった `waiting` の出会いは `failed` (`no_partner`) にする ([ADR-034](034-up-to-five-partners.md) で、2 人目からは 25 秒で切り上げることにした)。期限を見張る仕組みは置かず、`start_encounter` と `get_encounter` のたびに、期限を過ぎた出会いを先に `failed` にする
  - 進んでいる出会いがある人が `start_encounter` を呼んだら、新しく作らずにその出会いを返す
  - 同じ相手と続けて組むことは止めない (ADR-014)。[ADR-034](034-up-to-five-partners.md) で、会話を終えてから 24 時間たつか、両方が発見をご主人に見せ終えるまでは、同じ相手と組まないことにした
- 理由: D1 は書き込みを 1 つずつ流すので、1 つの `batch` の中なら、同時に呼ばれても 1 つの `waiting` に 2 人が入ったり、同じ人の出会いが 2 つできたりしない。Durable Object を足さずに済み、設定とデプロイが増えない。90 秒は、ホストの LLM が 9 回ほど呼び直すあいだで、発表のデモで相手役がツールを呼ぶまでの余裕を残しつつ、待たせすぎない長さとして選んだ。進んでいる出会いを返せば、ホストの LLM が `start_encounter` を呼び直しても出会いが増えず、エラーから立て直す手間もない
- 代償: 誰も呼ばないあいだは期限を過ぎた `waiting` が残り、次にだれかが呼んだときに `failed` になる。そのため `endedAt` は、期限ちょうどの時刻ではなく、`failed` にした時刻になる。期限の処理と組み合わせのために、`encounters` に `status` と `started_at` の索引を足す
- 次に検証すること: 本番のデモで 90 秒が足りるか
