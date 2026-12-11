# ADR-020: App の HTML は server のビルドで Worker に埋め込む

- 日付: 2026-12-11
- ステータス: Accepted (B 担当のまろん｡が決めた。A と取り込み方を決める約束だった (#11) ので、A の担当者のレビューで確かめる)
- 背景: `show_discoveries` は `_meta.ui.resourceUri` に `ui://alterneko/discoveries` を付けているが、server はそのリソースを登録していなかった。`apps/mcp-app` は Vite で 1 つの HTML にビルドする。A と B はお互いのコードを import しないので、ビルドした HTML を server にどう渡すかを決める必要があった
- 選択肢:
  - A. server が `apps/mcp-app/dist/index.html` を Vite の `?raw` で import し、Worker のコードに文字列として埋め込む
  - B. ビルドした HTML を Workers の静的アセットとして配り、リソースを読まれたときに `ASSETS` から取る
- 決定: A。リソースの MIME タイプは `text/html;profile=mcp-app`。`apps/mcp-app` のビルドは server を動かす前に流す (`pnpm dev`、`pnpm build`、`pnpm deploy`、Workers Builds のデプロイとプレビューのコマンド)
- 理由: 試作の demo-mcp-apps-vroid と同じ形で、MCP Apps のホストで表示できたことが分かっている。静的アセットを使うと、`cloudflare.config.ts` と Worker のルーティングの設定が増える。server が読むのはビルドした HTML だけなので、A のコードには依存しない
- 代償: `apps/mcp-app` を変えたら、ビルドし直すまで App に反映されない。`pnpm dev` の server は、ビルドし直した HTML を読み込んで再起動する。デプロイしたものは、もう一度デプロイするまで変わらない。Workers Builds のコマンドに `apps/mcp-app` のビルドを足す必要がある。HTML が大きくなるほど Worker のサイズも増える (VRM は埋め込まない)
- 次に検証すること: VRM をどこから配るか、App が VRM の URL をどう知るか、それに合わせた CSP (`_meta.ui.csp`) は [ADR-025](025-self-made-assets-from-server.md) で決めた。ホストがリソースをキャッシュするので、App を変えたときに URI のバージョンを上げるか
