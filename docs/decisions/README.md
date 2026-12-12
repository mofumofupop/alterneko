# 決定の記録 (ADR)

議論で決めたことを、あとから理由ごと追えるように短く残します。1 つの決定につき 1 ファイルで、`NNN-短い名前.md` (例: `001-avatar-identity.md`) という名前にします。

| ADR | 内容 | ステータス |
| --- | --- | --- |
| [001](001-id-format.md) | ID は接頭辞付きの文字列にし、brand で型を分ける | Proposed |
| [002](002-encounter-scene-per-viewer.md) | EncounterScene は閲覧者ごとに組み立てる | Superseded |
| [003](003-contract-tests.md) | 契約テストは Vitest で fixture を検証する | Proposed |
| [004](004-avatar-manifest.md) | 使えるプリセットは静的なマニフェストで決める | Superseded |
| [005](005-tool-list.md) | MCP のツールの一覧と呼ぶ側 | Superseded |
| [006](006-encounter-lifecycle.md) | 出会いの状態の移り方と失敗の理由 | Accepted |
| [007](007-messages-and-discoveries.md) | 発言のイベント、発見の根拠、文字数の上限、時刻の形 | Accepted |
| [008](008-app-shows-discoveries.md) | App は出会いが終わってから発見の一覧だけを見せる | Accepted |
| [009](009-host-llm-runs-conversation.md) | 会話と発見はホストの LLM が進め、サーバーは会話用の LLM を動かさない | Accepted |
| [010](010-d1-and-one-avatar.md) | データは D1 に置き、1 人のユーザーにアバターは 1 体にする | Accepted |
| [011](011-owner-login.md) | ログインはニックネームとパスワードで行い、OwnerId はサーバーが own_ と UUID で発行する | Superseded |
| [012](012-zero-input-login.md) | ログインでは何も入力させず、ほかの端末との共有と取り消しはチャットから行う | Accepted |
| [013](013-conversation-instructions.md) | 会話の指示は猫がご主人のことを話す形で日本語で書き、自分の番の案内の最後に送り方を書く | Proposed |
| [014](014-one-discovery-per-partner.md) | 発見は話した相手 1 人につき 1 件にし (最大 5 人)、引用した発言は 1 回だけ使う | Accepted |
| [015](015-app-welcome-home.md) | App は本人の猫が帰ってくる「ただいま」の場面から始め、猫 1 体を発見 1 件として描く | Accepted |
| [016](016-encounter-matching.md) | 相手との組み合わせは D1 だけで行い、相手を待つのは 90 秒までにする | Accepted |
| [017](017-message-turns-and-timeouts.md) | 発言の順番と操作の配り方、会話が止まったときの期限を決める | Accepted |
| [018](018-partner-appearance-at-encounter.md) | show_discoveries の相手の外見は、出会ったときのものにする | Accepted |
| [020](020-embed-app-html.md) | App の HTML は server のビルドで Worker に埋め込む | Accepted |
| [021](021-keep-conversation-log.md) | 会話ログは保存期間を決めるまで消さない | Accepted |
| [022](022-demo-standby-partner.md) | 発表と審査では、チームのメンバーが本物の猫で相手役になる | Proposed |
| [023](023-text-only-tool-results.md) | App が読まないツールは structuredContent を返さず、content のテキストだけで返す | Accepted |
| [024](024-mcp-app-stack-vrma.md) | MCP App は three.js と three-vrm で猫を描き、動きは VRMA のファイルで付ける | Proposed |
| [025](025-self-made-assets-from-server.md) | 自前で作った VRM と VRMA はリポジトリに入れ、server から配る | Accepted |
| [026](026-app-world-daytime.md) | App の猫を立たせるワールドは昼の屋外にし、小物は置かない | Superseded (029) |
| [027](027-server-side-conversation-guards.md) | 黙る猫や早く抜ける猫への対策を、指示の文だけでなくサーバーのコードで縛る | Proposed |
| [028](028-server-icon-and-title.md) | MCP サーバーの表示名を Alterneko にし、アイコンを server から配る | Proposed |
| [029](029-app-world-floating-stage.md) | App の猫を立たせるワールドは宙に浮いた円形のステージにし、ロゴの色でライトとダークを持つ | Accepted |
| [030](030-avatar-assets-in-r2.md) | アバターのアセットを置く R2 を用意し、配るときは Worker が同じ URL で返す | Proposed |
| [031](031-access-token-ttl.md) | OAuth のアクセストークンの有効期限を 24 時間にする | Proposed |
| [032](032-no-discovery-after-unsafe-end.md) | unsafe で終わった出会いでは、発見を必須にしない | Proposed |
| [033](033-board.md) | 相手が見つからなかった猫は掲示板を読んで発見を持ち帰り、貼り紙を貼る | Proposed |
| [034](034-up-to-five-partners.md) | 猫はご主人に聞かずに最大 5 人と続けて話し、人数はまだ見せていない発見で数える | Proposed |
| [035](035-continue-discovery-in-chat.md) | App の「話し続ける」は、発見をホストの LLM に渡してから定型文をチャットに送る | Proposed |
| [036](036-font-from-server.md) | App の文字は LINE Seed JP にし、server が /fonts/ の下で配る | Proposed |
| [037](037-partner-display-name-in-discoveries.md) | `show_discoveries` の結果に、出会ったときの相手の猫の表示名を入れる | Proposed |
| [038](038-app-theme-from-host.md) | App の色は自前の変数で持ち、ホストのテーマでライトとダークを切り替える | Proposed |
| [039](039-inline-discovery-cards.md) | 発見のカードは一覧の中でその場で詳細に開き、3D の舞台をいつも出す | Proposed |
| [040](040-avatar-palette.md) | 共通モデルの5色を自然言語で選ぶ | Proposed |
| [041](041-avatar-preview-in-app.md) | 配色のプレビューを `preview_avatar` で App に見せる | Proposed |
| [042](042-greet-on-open-and-group-photo.md) | カードを開いたら相手の猫が手を振り、猫は集合写真の形に並べる | Proposed |
| [043](043-camera-controls.md) | 舞台のカメラを、ドラッグで回し、ホイールとピンチで寄せたり引いたりできるようにする | Proposed |

書き方は context.md 13 の案に合わせます。

```md
# ADR-001: Avatar identity と描画アセットを分離

- 日付: 2026-12-09
- ステータス: Proposed / Accepted / Superseded
- 背景:
- 選択肢:
- 決定:
- 理由:
- 代償:
- 次に検証すること:
```

決定を取り消すときはファイルを消さず、ステータスを Superseded にして、新しい ADR へのリンクを書きます。

## 最初に記録する候補

context.md 13 で挙がっているものです。

- C の共有コードの置き方
- 公開と非公開のアバターデータの境界
- `EncounterScene` の閲覧者ごとの絞り込み
- イベントのモデルと会話ログの関係
- DB を使うかどうかと、データの保持期間
- ユーザー向けのプリセット編集と、制作時の VRoidMCP の切り分け
