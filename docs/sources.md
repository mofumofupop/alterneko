# 資料の場所

## 議論

- Discord (もふもふ サーバー) の step カテゴリ
  - step-all: 全体の連絡と決定
  - step-wb: ホワイトボードの写真
  - step-mcp: MCP の実装とレビューの連絡
  - step-design: ロゴと世界観のデザイン
  - step-techstack: 技術の候補
  - step-reference: デザインの参考
- メンバーごとの times チャンネル: 個人の作業ログ。おんねないの times-onne に context.md の元になった `NYARCADE_REPOSITORY_CONTRACTS_HANDOFF_2026-12-09.md` がある
- Notion の P2HACKS2026 ページ: メンバーの「もふもふできるぞ!」(得意なこと、やりたいこと) と「もふもふ議事録」(Day1〜Day3)
- mofumofupop/step-chatlog_2026 (非公開): Discord の日ごとの要約。決定事項、未決事項、次の話に分かれている
- Figma の FigJam ボード mfmfstep-draft: times-narikazu で共有された下書き

## 設計

- [context.md](context.md): 2026-12-09 夜の設計会議のための引き継ぎ資料
- mofumofupop/step-chatlog_2026 の `.draft/mcp.md`: MCP の設計書のドラフト。体験の流れ、会話の設計、データモデル、ツールの案がある
- mofumofupop/step-chatlog_2026 の `.draft/references.md`: 設計で参照した研究と技術資料

## 試作

試作のリポジトリは `prototypes/` にサブモジュールとして入れています。`git clone --recursive` で一緒に取れます。試作のコードは pnpm のワークスペース、oxlint、oxfmt の対象に入れていません。

- mofumofupop/demo-ai-to-ai (`prototypes/demo-ai-to-ai`): AI 同士が会話する MCP サーバーの試作と、会話の実験の記録。デプロイ先は `https://demo-ai-to-ai.mofumofupop.workers.dev/mcp`
- mofumofupop/demo-mcp-apps-vroid (`prototypes/demo-mcp-apps-vroid`): MCP App で VRoid のアバターを表示して歩かせる試作。ツールは `show_avatar` の 1 つで、引数は `x`、`z`、`from_x`、`from_z`。`structuredContent` で座標と VRM の URL を返す。使い方は `GUIDE.md` にある

## タスク

- GitHub Projects: mofumofupop の Project 7 (mfmf-alterneko)
- 手順は [development.md](development.md) の「作業の流れ」にある

## 大会

- p2hacks2026/regulation: ルールブック
- p2hacks2026/template: アピールシートの節構成
