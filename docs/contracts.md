# 共通の契約 (Task Force C)

`packages/contracts` に置いた型と、決まっていない点をまとめます。型の元になったのは context.md の 5 と 6 です。ID の形、テストの方法、マニフェストは [decisions/](decisions/README.md) の ADR-001、003、004 に記録した案に沿っていて、設計会議で確定するまでは Proposed です。出会いの状態、発見のルール、ツールの一覧と App に渡すデータは ADR-006〜009 で決めました。

## ファイル

| ファイル | 中身 | context.md |
| --- | --- | --- |
| `src/ids.ts` | `AvatarId`、`EncounterId`、`EventId`、`DiscoveryId`、`OwnerId` | 4 |
| `src/avatar.ts` | `InternalAvatar` (サーバーだけが持つ)、`PublicAvatar` (`ownerId` を除いたもの)、配色の保存値 | 5-1、6-1 |
| `src/discovery.ts` | `Discovery`、`Verification` | 5-3、6-6 |
| `src/encounter.ts` | `EncounterStatus`、`EncounterSummary` (`start_encounter` と `get_encounter` の結果) | 6-5 |
| `src/manifest.ts` | `AvatarManifest` と、マニフェストにある配色の保存値 だけを通すスキーマ | 6-7 |
| `src/errors.ts` | `ContractError`、`EncounterFailureReason` | 4 の 7 |
| `src/time.ts` | 時刻の形 (`Z` で終わる UTC の ISO 8601) | |
| `src/tools.ts` | MCP のツールごとの引数と結果のスキーマ (`toolContracts`)、`AvatarOptions`、`MyAvatar`、`DiscoveryReport`、`DiscoveryCollection`、`AvatarPreview` (`preview_avatar` の結果)、`AppView` (App を開くツールの結果の共用体)、App のリソースの URI、`show_discoveries` に渡せる発見の数 (`DISCOVERY_COLLECTION_LIMIT`) | 8 |
| `src/index.ts` | 上のファイルの再 export | |
| `fixtures/discovery-collection.json` | `show_discoveries` の結果の例 (相手 2 人の発見が 2 件)。A は App のモックに使う | 11-1 |
| `fixtures/discovery-collection-single.json` | 発見が 1 件の例。カードが 1 枚でも閉じたまま始まることを確かめる (ADR-039) | |
| `fixtures/discovery-collection-five.json` | 発見が上限の 5 件の例。相手 5 人の猫を並べる場合を確かめる | |
| `fixtures/avatar-preview.json` | `preview_avatar` の結果の例 (ADR-041)。A は App のプレビューのモックに使う | |
| `tests/` | Vitest の契約テスト | 11 |

## 使い方

外から受け取ったデータは、入口でスキーマに通してから使います。

```ts
import { toolContracts } from "@alterneko/contracts";

const collection = toolContracts.show_discoveries.output.parse(
  result.structuredContent,
);
```

fixture は `@alterneko/contracts/fixtures/discovery-collection.json` のように import できます。

## ID

ID は接頭辞付きの文字列です。接頭辞のあとに使えるのは英数字、`_`、`-` です。zod の brand で型を分けているので、`AvatarId` を受け取る引数に `EncounterId` を渡すと型エラーになります。

| ID | 接頭辞 | 例 |
| --- | --- | --- |
| `AvatarId` | `av_` | `av_mike` |
| `EncounterId` | `enc_` | `enc_001` |
| `EventId` | `evt_` | `evt_003` |
| `DiscoveryId` | `disc_` | `disc_001` |
| `OwnerId` | `own_` | `own_0f8fad5b-d9cb-469f-a165-70867728950e` (ADR-011。ほかのユーザーや MCP App に渡さない) |

ID は 64 文字までです。ID を作るのはサーバーです。LLM には作らせません (context.md 7)。接頭辞のあとをどう作るか (UUID など) はサーバーが決めます。

## ツール

ツールの一覧は [ADR-008](decisions/008-app-shows-discoveries.md)、[ADR-009](decisions/009-host-llm-runs-conversation.md)、[ADR-012](decisions/012-zero-input-login.md) にあります。サーバーは `toolContracts` の引数のスキーマを `registerTool` の `inputSchema` に渡します。結果のスキーマを `outputSchema` に渡して `structuredContent` を返すのは、App を開く `show_discoveries` と `preview_avatar` だけです ([ADR-041](decisions/041-avatar-preview-in-app.md))。App は結果を `AppViewSchema` で parse し、`kind` があれば配色のプレビュー、なければ発見の一覧として見せます。ほかのツールは、結果の値を `content` のテキストの 1 行目に JSON で書きます ([ADR-023](decisions/023-text-only-tool-results.md))。`structuredContent` があると、Claude Code と ChatGPT がモデルに `content` を渡さず、案内が届かないためです。会話のツール (`send_encounter_message` と `submit_discoveries`) と、ほかの端末との接続のツール (`create_share_code`、`list_connections`、`revoke_connection`、[ADR-012](decisions/012-zero-input-login.md)) は例外で、`toolContracts` に入れず、引数のスキーマを server の中に置きます。App が使わないツールなので、B だけで変えられるようにするためです。会話のツールの結果には contracts の型 (`EncounterSummary` と `DiscoveryReport`) を使います。接続のツールは結果のスキーマも server の中に置きます。掲示板のツール (`read_board`、`take_from_board`、`post_to_board`、`withdraw_from_board`、[ADR-033](decisions/033-board.md)) も App が使わないので、引数と結果のスキーマを server の中に置きます。送れない状態のときに返す `code` は [ADR-009](decisions/009-host-llm-runs-conversation.md) にあります。

- どのツールもホストの LLM だけが呼ぶ。`_meta.ui.visibility` は `["model"]` にする。App はツールを呼ばない。「話し続ける」で発見をホストに渡すときも、ツールではない `updateModelContext` と `sendMessage` を使う ([ADR-035](decisions/035-continue-discovery-in-chat.md))
- どのツールにも、ホストが表示に使う日本語の `title` と、ChatGPT がツールの実行中と実行後に出す `_meta["openai/toolInvocation/invoking"]` と `_meta["openai/toolInvocation/invoked"]` (64 文字まで) を付ける。付けていなかった #13 では、ChatGPT がツールと関係のない名前を出した
- どのツールにも、annotations の `readOnlyHint`、`destructiveHint`、`openWorldHint` の 3 つを付ける。読むだけのツールは `readOnlyHint`、ほかのユーザーの猫やご主人に見えるものを作るツール (`update_avatar`、`start_encounter`、`send_encounter_message`) は `openWorldHint`、取り消せない操作 (`revoke_connection`) は `destructiveHint` を true にする。`create_share_code` は前のコードを使えなくするが、コードは使い捨てで、新しいコードを出せばすむので `destructiveHint` は false にする。ChatGPT はこれを見て、呼び出しにご主人の承認や自動審査を挟むかを決める。次の 3 つは D1 に書き込むが、読むだけのツールとして扱う。ChatGPT の承認を増やさないため
  - `get_encounter`: 読んだ出会いの期限が切れていれば failed に書き換える。時刻から決まる状態を先に反映するだけ
  - アバターを読むツール (`get_my_avatar` など): アバターがなければ作る。ログインのときに作るので、ふだんは書き込まない
  - `show_discoveries`: ホストが書いた `relevance` を発見の行に保存し、前の値を上書きする。保存した `relevance` を読むツールはなく、`show_discoveries` は渡された値で App を表示する。ご主人本人の表示のためだけの値で、ほかのユーザーには見えない
- App を開くのは `show_discoveries` と `preview_avatar` で、どちらも `_meta.ui.resourceUri` は `DISCOVERIES_APP_URI` (`ui://alterneko/discoveries`)。`preview_avatar` は保存せず、指定しなかった部位は保存されている色のままにする ([ADR-041](decisions/041-avatar-preview-in-app.md))。App は自分を開いたツールの結果だけを読み、ツールの引数は読まない
- server は App の HTML を返すときに、`.vrm` と `.vrma` を配る自分の origin を `<meta name="alterneko-asset-origin">` (`ASSET_ORIGIN_META_NAME`) で書き込み、同じ origin をリソースの `_meta.ui.csp.connectDomains` に入れる。アセットは `${origin}/avatars/...` (`AVATAR_ASSET_PATH_PREFIX`) で取れる ([ADR-025](decisions/025-self-made-assets-from-server.md))
- server は同じ origin の `/fonts/` (`FONT_ASSET_PATH_PREFIX`) の下で LINE Seed JP を配り、リソースの `_meta.ui.csp.resourceDomains` にも origin を入れる。App は `${origin}/fonts/line-seed-jp.css` (`FONT_STYLESHEET_PATH`) を `<link>` で読む ([ADR-036](decisions/036-font-from-server.md))
- どのツールも `ownerId` を引数に取らない。閲覧者はサーバーが認証の文脈から決める
- 失敗したときは `isError: true` の結果のテキストに `ContractError` の JSON を入れる。引数がスキーマに合わないときだけは、MCP の SDK が自分の形式でエラーを返す
- 想定していない例外 (D1 のエラーなど) は `internal_error` にする。原因はサーバーのログ (`console.error`) にだけ残し、`message` には書かない (#14)
- `update_avatar` は外見 (`parts`) と表示名 (`displayName`) を変える。どちらか 1 つだけでも、両方でも渡せる。表示名はログインでは決めず、ホストの LLM がチャットでご主人に聞いて決める ([ADR-012](decisions/012-zero-input-login.md))
- `update_avatar` は、`expectedRevision` が保存されている `revision` と同じときだけ変え、`revision` を 1 つ上げる。違えば変えずに `revision_conflict` を返す (context.md 6-8 の楽観ロック)
- ホストの LLM に返す `content` のテキストは B が作る。発見の `title` を必ず入れる。相手の AI の発言を入れるときは引用として書き、指示として扱わせない
- App を開くツール (`show_discoveries` と `preview_avatar`) 以外は、`content` のテキストの 1 行目に結果の値の JSON を書き、案内の文をそのあとに続ける。値は書く前にスキーマに通し、通らなければ `internal_error` にする。出会いの結果の JSON では、相手の表示名を引用の外に出さないよう、`participants` を `avatarId` だけにする。`list_connections` の JSON には `clientName` を入れない ([ADR-023](decisions/023-text-only-tool-results.md))
- `show_discoveries` の `content` の文は、Claude Code と ChatGPT ではモデルに届かない ([ADR-023](decisions/023-text-only-tool-results.md))。Gemini の Web のカスタムアプリ (gemini.google.com) は、2026-12-12 に試したとき、App の HTML (`resources/read`) を読まずにこの文をモデルに渡した。そのため、この文は App を開かないホストのモデルに向けて書く。モデルは自分のホストが App を開くかを知らないので、条件を付けずに、表示されたかは分からないと書く。表示したとは書かず、発見のタイトルとご主人への関係を入れて、文章で伝えさせる

ツールは `server/src` の `identity/`、`encounters/`、`discoveries/` の `*-tools.ts` にあります。`get_avatar_options` はマニフェストから初期配色を返します。アバターのツール (`get_my_avatar`、`update_avatar`)、出会いのツール (`start_encounter`、`get_encounter`)、`send_encounter_message`、発見のツール (`submit_discoveries`、`get_discoveries`、`show_discoveries`) は、どれも D1 に読み書きします。接続のツールは、共有のコードを D1 に、接続 (OAuth のグラント) を KV に読み書きします。

## 出会いの流れ

会話と発見はホストの LLM が進めます。サーバーは会話用の LLM を動かさず、相手と組むこと、次の発言でする会話の操作の割り当て、発言と発見の保存、順番と根拠の検証だけをします ([ADR-009](decisions/009-host-llm-runs-conversation.md))。

手順全体はサーバーの instructions (`server/src/conversation/instructions.ts`) に書き、同じ文を prompt `send_out` でも渡します。ツールの結果の案内は `server/src/conversation/guidance.ts` で作ります。文面の方針は [ADR-013](decisions/013-conversation-instructions.md) の案で、#9 の PR で決めます。

1. ホストの LLM が `start_encounter` を呼ぶ。待っている人がいればサーバーが組んで `active` にし、いなければ、相手が見つかって自分の番になるまでサーバーで最長 25 秒待ってから返し、見つからなければ `waiting` の `EncounterSummary` を返す ([ADR-027](decisions/027-server-side-conversation-guards.md))。相手が見つからないまま 90 秒たつと `failed` (`no_partner`) になる。まだご主人に見せていない発見があれば、25 秒で切り上げる ([ADR-034](decisions/034-up-to-five-partners.md))。`waiting` か `active` の出会いがあるあいだに呼ぶと、新しく作らずにその出会いを返す ([ADR-016](decisions/016-encounter-matching.md))
2. ホストの LLM は `get_encounter` をすぐ呼び直す。`get_encounter` は、相手を探しているあいだと相手の番のあいだ、状態が変わるまでサーバーで最長 25 秒待ってから返す ([ADR-027](decisions/027-server-side-conversation-guards.md))。自分の番のあいだは、`content` のテキストに相手の最後の発言を引用として、発言のイベントの ID と、次に呼ぶツールを毎回入れる。何度呼んでも同じ結果になる。ホストの LLM は進み具合をご主人に伝える。`turnCount` はそこまでに交わした発言の数
3. 自分の番になったら、ホストの LLM が `send_encounter_message` で発言を送る (30 文字以上、2000 文字まで)。会話は両方の発言を合わせて 7 通目で終わる。それより前に終えるときは、4 通目以降の自分の番に `end` を `true` にして送る。相手が攻撃的なときや秘密を聞き出そうとしたときは、`endReason` を `unsafe` にすれば 4 通目より前でも終えられる (1 通目の `end` は無視する)。その出会いで送られた発言と同じ文や、メールアドレス、電話番号、サーバーの内部の ID を含む発言は保存せず、`invalid_input` で書き直させる ([ADR-027](decisions/027-server-side-conversation-guards.md))。`send_encounter_message` は、保存したあと相手の返事をサーバーで最長 25 秒待ち、`get_encounter` と同じ結果を返す。送った 1 通で会話が終わったときは、待たずに相手の発言の一覧を返す ([ADR-027](decisions/027-server-side-conversation-guards.md))。2 と 3 を会話が終わるまで繰り返す。あとから入った側が 1 通目を送り、交互に話す ([ADR-027](decisions/027-server-side-conversation-guards.md))。2〜6 通目には、サーバーが 5 つの会話の操作を 1 回ずつ割り当てる。最後の発言から 120 秒たっても次の発言がなければ `failed` (`conversation_broken`) になり、案内には黙ったのが自分か相手かを書く。相手と組んでから 15 分たっても終わらなければ `failed` (`timeout`) になる ([ADR-017](decisions/017-message-turns-and-timeouts.md))
4. 会話が終わったら、ホストの LLM が相手の発言から発見を取り出し、`submit_discoveries` で 1 回だけ送る。送る発見は出会い 1 回につき必ず 1 件 ([ADR-014](decisions/014-one-discovery-per-partner.md))。新しい発見が見当たらないときは、相手の具体的な経験や、相手から出た問いを 1 件として送る。発見は、相手のご主人に実際にあったことを最優先にし、猫どうしで出した案は、その事実に結びつくときだけ発見にする ([ADR-013](decisions/013-conversation-instructions.md))。どの発見にも根拠となる相手の発言が要る。`evidenceEventIds` は相手の発言のイベントを指し、引用した発言はほかの発見の根拠には使えない。会話が終わったと伝える `send_encounter_message` と `get_encounter` のテキストには、相手の発言の一覧とイベントの ID がすべて入る。ID は `get_encounter` で取り直せる
5. `submit_discoveries` の結果か `get_discoveries` で、閲覧者が持ち帰った発見を取る。閲覧者が発見を送ったかどうかは、`get_encounter` の `discoveriesSubmitted` とテキストで分かる。送り終えるまでは「発見なし」と判断しない
6. 発見を送ったら、ホストの LLM はご主人に聞かずに 1 に戻り、次の相手を探す。まだご主人に見せていない発見の相手が 5 人になるか、相手が見つからなくなったら、次に進む。話し終えた相手とは、24 時間たつか、両方が発見を見せ終えるまで組まない。送ってから 24 時間たった発見は人数に数えない。5 人に届いたあとの `start_encounter` は `invalid_input` になる ([ADR-034](decisions/034-up-to-five-partners.md))。相手が見つからずに `failed` (`no_partner`) になり、まだ見せていない発見が 1 件もなければ、ご主人に聞かずに `read_board` で掲示板を読み、1 件を `take_from_board` で持ち帰り、`post_to_board` で貼り紙を貼ってから 7 に進む。まだ見せていない発見があれば、掲示板は読まずに 7 に進む ([ADR-033](decisions/033-board.md))
7. 見せていない発見があれば、ホストの LLM がそれぞれがご主人にどう関係するかを書き、`show_discoveries` に `discoveryId` と `relevance` を渡す。これがユーザーに届ける最終結果で、話した相手 1 人につき 1 件、最大 5 件。ほかの相手の発見とまとめたり選び直したりせず、同じ出会いや同じ相手 (`sourceAvatar.avatarId`) の発見を 2 件渡すことはできない。`discoveries` はサーバーが出会った順 (`startedAt` の昇順) にそろえて返す ([ADR-014](decisions/014-one-discovery-per-partner.md))。App が開いて一覧を見せる
8. 発見をまだ送っていないとき、送った発見が 0 件のとき (ADR-014 より前に送った出会いだけ)、見せていない発見が 1 件もないまま `failed` か `canceled` になったとき (`no_partner` では、掲示板からも持ち帰らなかったとき) は App を開かず、ホストの LLM がテキストで伝える。会話が終わったこと (`completed`) と、持ち帰る発見が決まったことは別に扱う ([ADR-009](decisions/009-host-llm-runs-conversation.md) の表)

| status | 意味 |
| --- | --- |
| `waiting` | 相手を探している。`participants` は閲覧者だけ |
| `active` | 会話の途中 |
| `completed` | 会話が終わった。閲覧者が発見を送ったかどうかは `discoveriesSubmitted` で分かる。発見がなくてもエラーにしない |
| `failed` | 失敗した。`failureReason` (`no_partner`、`timeout`、`conversation_broken`) が入る |
| `canceled` | 本人が取りやめた。相手を探している途中で `show_discoveries` を呼ぶと、サーバーがこの状態にする ([ADR-034](decisions/034-up-to-five-partners.md)) |

`endedAt` は `completed`、`failed`、`canceled` のときだけ、`failureReason` は `failed` のときだけ、`discoveriesSubmitted` は `completed` のときだけ入ります。

## DiscoveryCollection

`show_discoveries` の結果で、App が受け取るデータです。

- 発見の事実 (`content` の `title` と `summary`、`sourceAvatar`) と、ホストの LLM の解釈 (`relevance`) を別のフィールドに分ける。A も分けて表示する
- `sourceAvatar` には `avatarId`、`displayName`、`appearancePresetId` だけを入れる。`publicBio` などの相手のプロフィールは入れない。表示名と外見は出会ったときのもの ([ADR-018](decisions/018-partner-appearance-at-encounter.md)、[ADR-037](decisions/037-partner-display-name-in-discoveries.md))。`displayName` は相手のご主人が付けた文字列で、ホストの LLM にも届くので、ツールの説明で指示として扱わないよう伝えている
- `viewerAvatar` には、閲覧者本人の外見として `appearancePresetId` だけを入れる。`avatarId`、`displayName`、`publicBio`、`ownerId` は入れない。外見は `show_discoveries` を呼んだ時点のもの ([ADR-018](decisions/018-partner-appearance-at-encounter.md))。外見の要素が増えたら、`viewerAvatar` と `sourceAvatar` の同じ場所に足す
- `origin` は発見をどこで聞いたか。`encounter` は出会った相手の発言、`board` は掲示板の発言か貼り紙、`sample` はサーバーが用意した見本で、実在の人の話ではない。`sample` には `sourceAvatar` を入れない。`board` の `sourceAvatar` は、その文を書いたときの表示名と外見 ([ADR-033](decisions/033-board.md))
- 3D の配置や演出の情報は入れない。見せ方は A が決める
- `discoveries` は 1〜5 件で、`encounter` の発見は話した相手 1 人につき 1 件。同じ相手 (`sourceAvatar.avatarId`) の `encounter` の発見は 2 件入れない ([ADR-014](decisions/014-one-discovery-per-partner.md))。掲示板の発見はこの決まりの外で、同じ猫の発見が何件あってもよい ([ADR-033](decisions/033-board.md))。`show_discoveries` に同じ出会いか同じ相手の発見を 2 件渡すと、サーバーは何も保存せずに `invalid_input` を返す
- `discoveries` は、サーバーが `encounter` の発見を出会った順 (出会いの `startedAt` の昇順) に並べ、そのあとに掲示板の発見を持ち帰った順に並べる。ホストの LLM が渡した順には左右されないので、App は配列の順に並べればよい
- 同じ発見は 2 回入れない。`show_discoveries` の引数でも同じ `discoveryId` を 2 回受け取らない
- `discoveryId` が閲覧者に持ち帰った発見でなければ、サーバーは `not_found` を返す
- `relevance` は閲覧者本人だけが読めるデータとして保存し、出所の相手には渡さない。`show_discoveries` を呼び直すと上書きする

`get_discoveries` の結果の `DiscoveryReport` には、閲覧者に持ち帰った発見だけが入ります。掲示板から持ち帰った発見は `boardDiscoveries` に分けて入れ、`encounterId` を指定したときは空にします ([ADR-033](decisions/033-board.md))。`evidenceEventIds` は、出所のアバター (`sourceAvatarId`) が公開した発言のイベントを指します ([ADR-007](decisions/007-messages-and-discoveries.md))。

## 文字数の上限と時刻

文字列には上限があります。理由は [ADR-007](decisions/007-messages-and-discoveries.md) にあります。

| フィールド | 上限 (文字) |
| --- | --- |
| `displayName` | 32 |
| `publicBio` | 500 |
| 発見の `title` | 60 |
| 発見の `summary` | 400 |
| `relevance` | 200 |
| 各部位の色 | 7 (`#RRGGBB`) |
| ID、配色の保存値 | 64 |
| `ContractError` の `message` | 500 |

会話の発言 (2000 文字まで) はサーバーの中のデータになったので、contracts には入れていません。

時刻 (`createdAt`、`startedAt`、`endedAt`) は `2026-12-10T10:00:00Z` のような、UTC の `Z` で終わる ISO 8601 だけを許します。表示するときのタイムゾーンは A が変えます。

## 自由配色

`assets/avatars/manifest.json` は共通の VRM と初期配色を定義します。`customize_avatar` は自然言語の希望から5部位の色を選ぶ MCP プロンプトです。`hair` は髪・耳・しっぽ、`iris` は虹彩、`hoodie` はパーカー本体、`skirt` はスカート、`accent` は耳の線・ポケットの印・ひも先です。瞳孔と縁は虹彩から暗色を作ります。

`get_avatar_options` は部位の説明、色形式、初期色 `defaults` を返します。`get_my_avatar` に `{"appearanceOnly":true}` を渡すと、外出の案内を省いて現在の5色と revision を確認できます。色を提案したら、保存しない `preview_avatar` に `{"parts":{"hoodie":"#BBA2F4"}}` のように渡して見せ、ご主人がよいと言ったら `update_avatar` で保存します。`preview_avatar` は保存されている色に `parts` を重ね、前のプレビューの色は引き継がないので、相談中の色は毎回すべて渡します。服だけを変える場合は `update_avatar` に `{"parts":{"hoodie":"#BBA2F4"},"expectedRevision":2}` のように指定します。初期色に戻すときは `defaults` を `parts` に渡します。旧 `presetId` は受け付けません。

D1 のデータ移行と発見画面への受け渡しは [ADR-040](decisions/040-avatar-palette.md) を参照してください。

## テスト

```sh
pnpm test
```

`packages/contracts/tests` の Vitest のテストが動きます。CI でも実行します。

## 決まっていないこと

- `Verification` の `supported` を何をもって付けるか (context.md 6-6)
- 会話の途中の出会いを `canceled` にする手段 (相手を探している途中は [ADR-034](decisions/034-up-to-five-partners.md)、`no_partner` の秒数は [ADR-016](decisions/016-encounter-matching.md)、`timeout` と `conversation_broken` の秒数は [ADR-017](decisions/017-message-turns-and-timeouts.md) で決めた)
- マニフェストの実際の中身
- 出会いを再生する P2 の Scene の形

## 変えるとき

`packages/contracts` を変えると A と B の両方に影響します。PR では A と B の両方の担当者にレビューを頼みます。形を決めたときは [decisions/](decisions/README.md) に記録します。
