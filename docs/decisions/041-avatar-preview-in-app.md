# ADR-041: 配色のプレビューを App で見せる

- 日付: 2026-12-12
- ステータス: Proposed ([#117](https://github.com/mofumofupop/alterneko/issues/117))
- 背景: [ADR-040](040-avatar-palette.md) で、ご主人の言葉からホストの LLM が猫の 5 部位の色を決め、`update_avatar` で保存できるようになった。ただ、保存する前に色を確かめる手段がなかった。[ADR-008](008-app-shows-discoveries.md) では、App は発見があるときだけ開くことにしていた
- 選択肢:
  - 色の確かめ方: 保存してから `show_discoveries` で見る / 保存しないツールで App を開く
  - App が 2 種類の結果を見分ける方法: contracts に判別共用体を置く / App の側で順に parse する
- 決定:
  - 保存しないツール `preview_avatar` を足す。引数は `{ parts? }` で、`parts` は 5 部位の一部 (`AvatarParts` の partial)。指定しない部位は保存されている色のままにする
  - 結果は `AvatarPreview` (`{ kind: "avatar-preview", appearancePresetId }`) で、`structuredContent` で返して App を開く。`appearancePresetId` は ADR-040 の `mint1-…` の形に限る
  - App を開くツールは `show_discoveries` と `preview_avatar` の 2 つになる。App のリソースは同じ `DISCOVERIES_APP_URI` を使う
  - App は自分を開いたツールの結果を contracts の `AppViewSchema` (`AvatarPreview` と `DiscoveryCollection` の共用体) で 1 回だけ parse し、`kind` があればプレビュー、なければ発見の一覧として見せる。`DiscoveryCollection` は strictObject なので、`kind` を持つ値は通らず、2 つが同時に通ることはない。`DiscoveryCollection` に `kind` を足すと、いまの結果と fixture をすべて変えることになるので、足さない
  - 結果に `avatarId`、`ownerId`、`revision` は入れない。App は保存しないので使わない
  - 「いまの色」との比べた表示や、部位ごとの色の一覧は出さない
- 理由: ご主人は色を言葉で頼むので、保存する前に 3D で見られれば、何度も保存し直さずに済む。App が見分ける方法を contracts に置けば、A と B が同じ 1 つのスキーマを使える
- 代償:
  - App は発見がないときにも開くようになる。ADR-008 の「App は発見があるときだけ開く」を更新する
  - App は、プレビューの画面と発見の一覧の画面の 2 つを持つ
- 次にやること: B が `preview_avatar` を server に足す。A が App のプレビューの画面を作る
