# 共通の契約 (Task Force C)

`packages/contracts` に置いた型と、決まっていない点をまとめます。型の元になったのは context.md の 5 と 6 です。ID の形、`EncounterScene` の形、テストの方法、マニフェストは [decisions/](decisions/README.md) の ADR-001〜004 に記録した案に沿っていて、設計会議で確定するまでは Proposed です。ツールの一覧、出会いの状態、発言と発見のルールは ADR-005〜007 で決めました。

## ファイル

| ファイル | 中身 | context.md |
| --- | --- | --- |
| `src/ids.ts` | `AvatarId`、`EncounterId`、`EventId`、`DiscoveryId`、`OwnerId` | 4 |
| `src/avatar.ts` | `AvatarPreset`、`InternalAvatar` (サーバーだけが持つ)、`PublicAvatar` (`ownerId` を除いたもの) | 5-1、6-1 |
| `src/event.ts` | `WorldEvent`。`type` で `payload` の形が決まる判別共用体 | 5-2、6-4 |
| `src/discovery.ts` | `Discovery`、`Verification` | 5-3、6-6 |
| `src/encounter.ts` | `EncounterStatus`、`EncounterSummary` (`start_encounter` の結果) | 6-5 |
| `src/scene.ts` | `EncounterScene`。MCP App が 1 回の交流を再生するための、閲覧者ごとの表示用データ | 5-4、6-2 |
| `src/manifest.ts` | `AvatarManifest` と、マニフェストで許可された組み合わせだけを通すプリセットのスキーマ | 6-7 |
| `src/errors.ts` | `ContractError`、`EncounterFailureReason` | 4 の 7 |
| `src/time.ts` | 時刻の形 (`Z` で終わる UTC の ISO 8601) | |
| `src/tools.ts` | MCP のツールごとの呼ぶ側、引数、結果のスキーマ (`toolContracts`)、`AvatarOptions`、`MyAvatar`、`DiscoveryReport` | 8 |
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

ID は 64 文字までです。ID を作るのはサーバーです。LLM には作らせません (context.md 7)。接頭辞のあとをどう作るか (UUID など) はサーバーが決めます。

## ツール

ツールの一覧は [ADR-005](decisions/005-tool-list.md) にあります。サーバーは `toolContracts` のスキーマを `registerTool` の `inputSchema` と `outputSchema` に渡し、App は結果をそのスキーマで検証します。

```ts
import { toolContracts } from "@alterneko/contracts";

const scene = toolContracts.get_encounter_scene.output.parse(
  result.structuredContent,
);
```

- どのツールも `ownerId` を引数に取らない。閲覧者はサーバーが認証の文脈から決める
- 呼ぶ側は MCP Apps の `_meta.ui.visibility` に入れる。`model` がホストの LLM、`app` が MCP App
- 失敗したときは `isError: true` の結果のテキストに `ContractError` の JSON を入れる。引数がスキーマに合わないときだけは、MCP の SDK が自分の形式でエラーを返す
- ホストの LLM に返す `content` のテキストは B が作る。テキストには発見の `title` を必ず入れる。相手の AI の発言は引用として書き、指示として扱わせない

`server` には、fixture を返すだけのダミーのツールを登録してあります (`server/src/mcp/fixture-tools.ts`)。どの結果にも「開発用のダミーデータで、実際の出会いではない」という一文が付きます。本物の実装に置き換えたら消します。

## 出会いの状態

[ADR-006](decisions/006-encounter-lifecycle.md) のとおり、`start_encounter` は相手を待たずに `waiting` を返します。会話は 1 ターンごとに保存するので、App は `get_encounter_scene` を呼び直して途中経過を取ります。

| status | 意味 | Scene の中身 |
| --- | --- | --- |
| `waiting` | 相手を探している | `avatars` は閲覧者だけ、`events` は空 |
| `active` | 会話の途中 | そこまでのイベント |
| `completed` | 会話が終わった | すべてのイベントと、閲覧者向けの発見 |
| `failed` | 失敗した | `failureReason` (`no_partner`、`timeout`、`conversation_broken`) と、失敗するまでのイベント |
| `canceled` | 本人が取りやめた | そこまでのイベント |

## EncounterScene

`EncounterScene` はサーバーが閲覧者ごとに組み立てます。

- `viewerAvatarId` はだれのために組み立てたかを表す。`discoveries` にはこのアバターに持ち帰る発見だけが入る
- `discoveries` の各要素には `encounterId` と `forAvatarId` がない。Scene の `encounterId` と `viewerAvatarId` と同じになるから
- `status` で出会いの状態 (`waiting`、`active`、`completed`、`failed`、`canceled`) を表す。発見がない完了は `status: "completed"` と `discoveries: []` で表し、エラーにはしない
- `failed` のときだけ `failureReason` を入れる
- `message.exchanged` は会話の 1 ターンで、`payload.text` には相手の AI に送った発言の全文を入れる。公開範囲はその出会いの参加者だけ (ADR-007)
- `payload.act` は、サーバーが割り当てた会話の操作。いまの値は `KnownMessageActSchema` の 5 つだが、ほかの値も入りうるので、知らない値はデフォルトの演出で表示する
- ほかの参加者向けの発見の `discovery.found` イベントは入れない

`EncounterSceneSchema` は形に加えて、次の参照と順番も検証します (context.md 11-2)。

- `avatarId`、イベントの `id`、発見の `id` が重複していない
- `viewerAvatarId`、イベントの `actorAvatarId` と `targetAvatarId`、発見の `sourceAvatarId` が `avatars` にいる
- イベントの `encounterId` が Scene の `encounterId` と同じ
- `sequence` が配列の順に大きくなる。連番でなくてもよい
- `discovery.found` の `discoveryId` が `discoveries` にある
- 発見の `evidenceEventIds` が、同じ Scene の `message.exchanged` のイベントを指し、その発言者が発見の `sourceAvatarId` と同じ
- `failureReason` が `failed` のときだけある

閲覧者に見せてはいけない情報が混ざっていないかは、認証の文脈がないと判断できないので、サーバーで確かめます。

## 文字数の上限と時刻

文字列には上限があります。理由は [ADR-007](decisions/007-messages-and-discoveries.md) にあります。

| フィールド | 上限 (文字) |
| --- | --- |
| `message.exchanged` の `payload.text` | 2000 |
| `displayName` | 32 |
| `publicBio` | 500 |
| 発見の `title` | 60 |
| 発見の `summary` | 400 |
| 発見の `whyRelevant` | 200 |
| ID、プリセットの値、`act` | 64 |
| `ContractError` の `message` | 500 |

時刻 (`createdAt`、`startedAt`、`endedAt`) は `2026-12-10T10:00:00Z` のような、UTC の `Z` で終わる ISO 8601 だけを許します。表示するときのタイムゾーンは A が変えます。

## マニフェスト

`assets/avatars/manifest.json` に、素体ごとに使える `variantId`、`colorId`、`accessoryIds` と、表示に使う `.vrm` のパスを書きます。`createAvatarPresetSchema(manifest)` で、そのマニフェストで許可された組み合わせだけを通すスキーマを作れます。

今の中身は context.md 5-4 の例から取った仮の値です。`default-v1.vrm` はまだありません。共通素体ができたら書き換えます。

## fixture

| ファイル | 内容 |
| --- | --- |
| `happy-path.json` | 2 体のアバター。開始、発言 2 つ、発見、終了。発見は相手の発言を根拠にしている |
| `happy-path-shiro.json` | `happy-path` と同じ出会いを相手 (`av_shiro`) から見た Scene。みけ向けの発見と、その `discovery.found` が入らない。B が閲覧者ごとに絞り込むときの正解 |
| `waiting.json` | 相手を探している。`avatars` は閲覧者だけ |
| `active.json` | 会話の途中。開始と最初の発言まで |
| `failed.json` | 会話の途中で切れた。`failureReason: "conversation_broken"` |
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
- `Verification` の `supported` を何をもって付けるか (context.md 6-6)
- 会話ログの保存期間 (context.md 6-3)
- `revision` による楽観ロックの使い方 (context.md 6-8)
- `AvatarOptions` の形、`SceneAvatar` に `publicBio` を入れるか、App だけが呼ぶツールの範囲 (A の決定を待つ)
- `timeout` と `no_partner` の秒数、`canceled` をどのツールで起こすか
- マニフェストの実際の中身

## 変えるとき

`packages/contracts` を変えると A と B の両方に影響します。PR では A と B の両方の担当者にレビューを頼みます。形を決めたときは [decisions/](decisions/README.md) に記録します。
