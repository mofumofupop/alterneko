# 共通の契約 (Task Force C)

`packages/contracts` に置いた型と、決まっていない点をまとめます。型の元になったのは context.md の 5 と 6 です。ID の形、`EncounterScene` の形、テストの方法、マニフェストは [decisions/](decisions/README.md) に記録した案に沿っています。どれも設計会議で確定するまでは Proposed です。

## ファイル

| ファイル | 中身 | context.md |
| --- | --- | --- |
| `src/ids.ts` | `AvatarId`、`EncounterId`、`EventId`、`DiscoveryId`、`OwnerId` | 4 |
| `src/avatar.ts` | `AvatarPreset`、`InternalAvatar` (サーバーだけが持つ)、`PublicAvatar` (`ownerId` を除いたもの) | 5-1、6-1 |
| `src/event.ts` | `WorldEvent`。`type` で `payload` の形が決まる判別共用体 | 5-2、6-4 |
| `src/discovery.ts` | `Discovery`、`Verification` | 5-3、6-6 |
| `src/encounter.ts` | `EncounterStatus` | 6-5 |
| `src/scene.ts` | `EncounterScene`。MCP App が 1 回の交流を再生するための、閲覧者ごとの表示用データ | 5-4、6-2 |
| `src/manifest.ts` | `AvatarManifest` と、マニフェストで許可された組み合わせだけを通すプリセットのスキーマ | 6-7 |
| `src/errors.ts` | `ContractError` | 4 の 7 |
| `src/index.ts` | 上のファイルの再 export | |
| `fixtures/` | A と B が共通で使う `EncounterScene` の JSON | 11-1 |
| `tests/` | Vitest の契約テスト | 11 |

## 使い方

外から受け取ったデータは、入口でスキーマに通してから使います。

```ts
import { EncounterSceneSchema } from "@alterneko/contracts";

const scene = EncounterSceneSchema.parse(structuredContent);
```

fixture は `@alterneko/contracts/fixtures/happy-path.json` のように import できます。A はこれをモックとして描画し、B は同じ形を返せているかを確かめます。

## ID

ID は接頭辞付きの文字列です。接頭辞のあとに使えるのは英数字、`_`、`-` です。zod の brand で型を分けているので、`AvatarId` を受け取る引数に `EncounterId` を渡すと型エラーになります。

| ID | 接頭辞 | 例 |
| --- | --- | --- |
| `AvatarId` | `av_` | `av_mike` |
| `EncounterId` | `enc_` | `enc_001` |
| `EventId` | `evt_` | `evt_003` |
| `DiscoveryId` | `disc_` | `disc_001` |
| `OwnerId` | なし | 形は未決 |

ID を作るのはサーバーです。LLM には作らせません (context.md 7)。接頭辞のあとをどう作るか (UUID など) はサーバーが決めます。

## EncounterScene

`EncounterScene` はサーバーが閲覧者ごとに組み立てます。

- `viewerAvatarId` はだれのために組み立てたかを表す。`discoveries` にはこのアバターに持ち帰る発見だけが入る
- `discoveries` の各要素には `encounterId` と `forAvatarId` がない。Scene の `encounterId` と `viewerAvatarId` と同じになるから
- `status` で出会いの状態 (`waiting`、`active`、`completed`、`failed`、`canceled`) を表す。発見がない完了は `status: "completed"` と `discoveries: []` で表し、エラーにはしない
- `message.exchanged` の `payload.text` には公開してよい発言だけを入れる

`EncounterSceneSchema` は形に加えて、次の参照と順番も検証します (context.md 11-2)。

- `avatarId`、イベントの `id`、発見の `id` が重複していない
- `viewerAvatarId`、イベントの `actorAvatarId` と `targetAvatarId`、発見の `sourceAvatarId` が `avatars` にいる
- イベントの `encounterId` が Scene の `encounterId` と同じ
- `sequence` が配列の順に大きくなる。連番でなくてもよい
- `discovery.found` の `discoveryId` が `discoveries` にある
- 発見の `evidenceEventIds` が、同じ Scene の `message.exchanged` のイベントを指す

閲覧者に見せてはいけない情報が混ざっていないかは、認証の文脈がないと判断できないので、サーバーで確かめます。

## マニフェスト

`assets/avatars/manifest.json` に、素体ごとに使える `variantId`、`colorId`、`accessoryIds` と、表示に使う `.vrm` のパスを書きます。`createAvatarPresetSchema(manifest)` で、そのマニフェストで許可された組み合わせだけを通すスキーマを作れます。

今の中身は context.md 5-4 の例から取った仮の値です。`default-v1.vrm` はまだありません。共通素体ができたら書き換えます。

## fixture

| ファイル | 内容 |
| --- | --- |
| `happy-path.json` | 2 体のアバター。開始、発言 2 つ、発見、終了。発見は相手の発言を根拠にしている |
| `no-discovery.json` | 発見がないまま完了した出会い。`discoveries: []` |
| `invalid-reference.json` | `discoveryId`、`sourceAvatarId`、`evidenceEventIds` が存在しないものを指していて、検証で拒否される |

context.md 11-1 で「余裕があれば」とされている `unauthorized-viewer.json` と `invalid-preset.json` は作っていません。前者はサーバーの認可と合わせて作ります。後者の検証は `tests/manifest.test.ts` で確かめています。

## テスト

```sh
pnpm test
```

`packages/contracts/tests` の Vitest のテストが動きます。CI でも実行します。

## 決まっていないこと

- `OwnerId` の形。OAuth の subject を使うか、Alterneko で独自に発行するか
- `ContractError` の `code` の値。context.md 4 の「失敗と空状態」の項目から仮に付けた名前
- `Verification` の `supported` を何をもって付けるか (context.md 6-6)
- 発言のイベントをだれまで見られるか、会話ログの保存期間 (context.md 6-3)
- `revision` による楽観ロックの使い方 (context.md 6-8)
- 会話の 1 ターンを 1 イベントにするか、要約したイベントにするか (context.md 6-9)
- マニフェストの実際の中身

## 変えるとき

`packages/contracts` を変えると A と B の両方に影響します。PR では A と B の両方の担当者にレビューを頼みます。形を決めたときは [decisions/](decisions/README.md) に記録します。
