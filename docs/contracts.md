# 共通の契約 (Task Force C)

`packages/contracts` に置いた型と、決まっていない点をまとめます。型の元になったのは context.md の 5 と 6 です。context.md はスキーマを「未確定案」としているので、ここにある型も設計会議までのたたき台です。

## ファイル

| ファイル | 中身 | context.md |
| --- | --- | --- |
| `src/avatar.ts` | `AvatarPreset`、`InternalAvatar` (サーバーだけが持つ)、`PublicAvatar` (`ownerId` を除いたもの) | 5-1、6-1 |
| `src/event.ts` | `WorldEvent`。`type` で `payload` の形が決まる判別共用体 | 5-2、6-4 |
| `src/discovery.ts` | `Discovery`、`Verification` | 5-3、6-6 |
| `src/encounter.ts` | `EncounterStatus` | 6-5 |
| `src/scene.ts` | `EncounterScene`。MCP App が 1 回の交流を再生するための表示用データ | 5-4 |
| `src/errors.ts` | `ContractError` | 4 の 7 |
| `src/index.ts` | 上のファイルの再 export | |
| `fixtures/` | A と B が共通で使う JSON。まだ空 | 11-1 |
| `tests/` | 契約テスト。まだ空で、テストランナーも決めていない | 11 |

## 決めてあること

- ID の扱い: `ownerId` は内部の認証 ID で、ほかのユーザーや MCP App には渡さない。公開するのは `avatarId`
- イベントの種類は `encounter.started`、`message.exchanged`、`discovery.found`、`encounter.ended` の 4 つ。`type` ごとに `payload` の形を変える
- `Verification` (`unverified`、`supported`、`disputed`) は内容の確からしさを表し、本人にとって新しい情報だったかどうかは表さない
- 発見がなかった出会いはエラーではない。`discoveries: []` で表す

## 決まっていないこと

- `EncounterScene.discoveries` から `encounterId`、`forAvatarId`、`createdAt` を除いている。context.md 5-4 の例がこの形だったので合わせたが、意図して除いたのかは確認していない
- `ContractError` の `code` の値は、context.md 4 の「失敗と空状態」の項目から仮に付けた名前
- プリセットの ID の集合と、アセットとの対応を書くマニフェスト (`assets/avatars/manifest.json`)
- `EncounterScene` を閲覧者ごとに絞り込む方法 (context.md 6-2)
- 発言のイベントをだれまで見られるか (context.md 6-3)
- `revision` による楽観ロックの使い方 (context.md 6-8)

## fixture の予定

context.md 11-1 の案です。

| ファイル | 内容 |
| --- | --- |
| `happy-path.json` | 2 体のアバター。開始、発話、発見、終了。発見に出所のイベントがある |
| `no-discovery.json` | 交流は終わるが `discoveries: []` |
| `invalid-reference.json` | 存在しない `sourceAvatarId`、`discoveryId`、`evidenceEventIds` を含み、検証で拒否される |
| `unauthorized-viewer.json` | 余裕があれば。`ownerId` や非公開の情報が公開レスポンスに混ざらないかを調べる |
| `invalid-preset.json` | 余裕があれば。許可されていない組み合わせのプリセットを拒否する |

zod で確かめられるのは各オブジェクトの形までです。`actorAvatarId` が `avatars` にあるか、`sequence` が昇順か、といった参照の整合性は別に検証を書きます (context.md 11-2)。

## 変えるとき

`packages/contracts` を変えると A と B の両方に影響します。PR では A と B の両方の担当者にレビューを頼みます。形を決めたときは [decisions/](decisions/README.md) に記録します。
