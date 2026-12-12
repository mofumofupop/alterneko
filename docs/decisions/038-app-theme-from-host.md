# ADR-038: App の色は自前の変数で持ち、ホストのテーマでライトとダークを切り替える

- 日付: 2026-12-12
- ステータス: Proposed (A 担当の wheatBread1306 が #98 で進め、PR でレビューを受ける)
- 背景: Figma の UI 決定版は、App の色を変数「UI 現状」にまとめ、ライトとダークの 2 つのモードを持っている。3D の舞台にもダークの見た目がある ([ADR-029](029-app-world-floating-stage.md)) が、App は色の決まりを持たず、舞台はライトに固定していた
- 選択肢:
  - 色: Figma の変数を自前の CSS 変数にする / ホストが渡す色 (`hostContext.styles.variables`) に合わせる
  - テーマの決め方: ホストの `hostContext.theme` を先に使う / 端末の `prefers-color-scheme` だけを見る
- 決定:
  - 色は `apps/mcp-app/src/style.css` の CSS 変数で持つ。名前は Figma の変数の `/` を `-` にしたもので、`/authorize` の画面とそろえる。ホストが渡す色は使わない
  - テーマは、ホストの `hostContext.theme`、端末の `prefers-color-scheme` の順に、最初に決まったものを使う。開発サーバーを直接開いたときだけ、`?theme=` を最優先にする
  - ホストの通知 (`ui/notifications/host-context-changed`) か端末の設定が変わったら、`<html>` の `data-theme` と `color-scheme`、3D の舞台を切り替える。舞台は作り直さず、`world.setTheme()` で色だけを変える
  - ロゴはライト版の SVG だけを App の HTML に埋め込み、塗りを CSS 変数 `--logo-ink` と `--logo-main` で差し替える。変数はここで持ち、ロゴを置くのは #102 でする
- 理由: ホストと端末の設定は違うことがあるので、App を囲むホストの画面に合わせるには `hostContext.theme` を先に見る必要がある。色までホストに合わせると、ホストごとに見た目が変わり、3D の舞台や `/authorize` の画面とそろわない。舞台を作り直すと、VRM を読み直し、モーションも最初に戻ってしまう
- 代償: 同じ色を App と `/authorize` の 2 か所に書くので、Figma の値が変わったら両方を直す。ロゴの塗りは SVG に書かれた色の値を目印に差し替えるので、SVG を書き出し直して値の書き方が変わると、ダークでもライトの色のまま出る
- 次に検証すること: Claude と ChatGPT で、ホストをダークにしたときと、App を開いたまま切り替えたときに、App の色と舞台が変わるか。iframe の地に、ホストと違う色が出ないか
