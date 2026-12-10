# ADR-002: EncounterScene は閲覧者ごとに組み立てる

- 日付: 2026-12-09
- ステータス: Superseded ([ADR-008](008-app-shows-discoveries.md)。App が出会いを再生しなくなり、`EncounterScene` を contracts から消した)
- 背景: context.md 5-4 の `EncounterScene` の例では、`discoveries` から `encounterId`、`forAvatarId`、`createdAt` が抜けていて、意図したものか書き漏れかが未決だった。context.md 6-2 は、見る人によって持ち帰る発見が違うので、サーバーが閲覧者ごとに組み立てることを提案している
- 選択肢:
  - A. 5-4 の例のまま
  - B. `Discovery` をそのまま入れる
  - C. `viewerAvatarId` を持たせ、閲覧者本人に持ち帰る発見だけを入れる
- 決定: C。あわせて次のことも決めた
  - `discoveries` の各要素から `encounterId` と `forAvatarId` を省き、`createdAt` は残す
  - 出会いの状態を表す `status` を足す。発見なしや失敗を、UI が捏造せずに表示するため (context.md 6-5)。`failed` のときは `failureReason` も入れる (ADR-006)
  - ほかの参加者向けの発見の `discovery.found` イベントも Scene から消す。残すと、イベントが指す発見が `discoveries` になく、参照の検証で拒否される
  - 発見の `evidenceEventIds` は、`sourceAvatarId` の発言 (`message.exchanged`) を指さなければならない。自分の発言を根拠にして出所だけ相手にした発見を通さないため
- 理由: MCP App が `forAvatarId` で絞り込まなくてよくなり、ほかの人向けの発見が渡る経路もなくなる
- 代償: 同じ出会いでも閲覧者ごとに別の Scene になる。サーバーは閲覧者を認証の文脈から決める必要がある
- 次に検証すること: 発言のイベントを相手側にどこまで見せるか (context.md 6-3)。今は出会いの参加者全員に見せる (ADR-007)

参照と順番の整合性 (`actorAvatarId` が `avatars` にいるか、`sequence` が昇順か、など) は `EncounterSceneSchema` の中で検証する。context.md 11-2 で「`superRefine` などに入れられるもの」とされている範囲で、認証の文脈が要る検査はサーバーに残す。
