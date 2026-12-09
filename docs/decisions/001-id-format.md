# ADR-001: ID は接頭辞付きの文字列にし、brand で型を分ける

- 日付: 2026-12-09
- ステータス: Proposed (まろん｡が選んだ案。設計会議で確定する)
- 背景: `avatarId`、`encounterId`、`eventId`、`discoveryId` はどれも文字列で、取り違えても型では分からない。context.md 4 では ID の生成主体と公開範囲を C で決めることになっている
- 選択肢:
  - A. 空でない文字列なら何でも通す
  - B. UUID に固定する
  - C. `av_`、`enc_`、`evt_`、`disc_` の接頭辞を検証し、zod の brand で型を分ける
- 決定: C
- 理由: ログや fixture で ID を見たときに何の ID かが分かる。型が分かれるので、`AvatarId` の引数に `EncounterId` を渡すミスをコンパイル時に見つけられる
- 代償: 接頭辞のない ID を受け取れない。試作の demo-ai-to-ai の ID とは形が違う
- 次に検証すること: `OwnerId` の形 (OAuth の subject を使うか、独自に発行するか)。接頭辞のあとを UUID にするか連番にするか
