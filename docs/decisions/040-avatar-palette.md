# ADR-040 猫の5部位を自由に配色する

- 日付 2026-12-12
- ステータス Proposed（[PR #113](https://github.com/mofumofupop/alterneko/pull/113)）
- [ADR-004](004-avatar-manifest.md) と ADR-008 のプリセット選択の部分を更新する。

## 決定

モデルの形状は固定し、ユーザーの希望をホストの LLM が髪、虹彩、パーカー、スカート、アクセントの5色に変換する。サーバーは各色を `#RRGGBB` に限定し、指定部分を同じ revision の現在値に重ねる。モデルのパスと初期色だけをマニフェストに置く。名前付きの選択肢をなくし、存在しないメガネやリボンを LLM が案内するのを防ぐ。

## 保存と移行

既存の列と発見画面の `appearancePresetId` は維持する。値は `mint1-` に hair、iris、hoodie、skirt、accent の順で大文字の16進数各6桁を連結した36文字。相手は出会い・投稿当時、本人は現在の配色を表示する。部位を増やす場合は形式の版を上げる。

D1 のマイグレーション `0012_avatar_palette.sql` が必要。本人、出会いの参加者、掲示板の貼り紙の旧3種を、従来実際に表示された白髪とミントの5色に統一する。自由配色と revision は変えない。移行後の値から旧3種を区別できないため、旧版へ戻す場合には移行前の記録が必要になる。

Workers Builds は通常、デプロイ前にプレビューでは `pnpm db:migrate:preview`、本番では `pnpm db:migrate:remote` を実行する。共有プレビューで旧アプリは新形式を表示できない場合がある。旧 Worker が移行後に書いた旧値も新アプリには初期色で渡す。

保存する前の配色は、`preview_avatar` で App に見せる ([ADR-041](041-avatar-preview-in-app.md))。
