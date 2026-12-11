# assets

`apps/mcp-app` と `server` の両方から使う素材を置きます。

| フォルダ | 中身 |
| --- | --- |
| `avatars/runtime/` | 表示に使う `.vrm`。自前で作ったものだけを入れる |
| `avatars/motions/` | 猫の動きの `.vrma` (VRM Animation)。自前で作ったものだけを入れる |
| `avatars/source/` | 編集元の `.vroid`。コミットしない |
| `brand/` | ロゴなど、作品の見た目に関わる素材 |

## アバター

`.vroid` (VRoid Studio の編集元) と `.vrm` (表示用) は別のファイルです。共通素体の `.vroid` はチーム内で保全しますが、公開や配布ができるかとライセンスが決まっていないので、このリポジトリには入れません (`.gitignore` で `*.vroid` を除外しています)。共有の場所はチームで決めます。

どのプリセットがどのアセットに対応するかは `avatars/manifest.json` に書きます。形は `packages/contracts` の `AvatarManifestSchema` で決めています。今の値は仮のもので、`default-v1.vrm` はまだありません (docs/decisions/004-avatar-manifest.md)。

## リポジトリに入れるもの

チームが自前で作った `.vrm` と `.vrma` はリポジトリに入れて公開し、server (MCP サーバーの Worker) が `/avatars/` の下で配ります。App はそこから取得します ([ADR-025](../docs/decisions/025-self-made-assets-from-server.md))。

- 入れないもの: `.vroid`、購入したモデルとそれを変換したもの (研究と検証のためにローカルの `apps/mcp-app/.local/` だけで扱う)、編集元の `.blend` と Tripo から書き出した `.fbx` (`.gitignore` で除外している。リポジトリに入れるのは実行用の `.vrm` と `.vrma` だけ)
- 1 ファイルは数 MB を目安に軽くします。Cloudflare Workers の静的アセットは 1 ファイル 25 MiB まで、GitHub は 100 MB までです。試作で使った VRoid のサンプルは約 18.9 MB でした。Git LFS は使いません
- ファイル名に版を付けます (例: `test-v1.vrm`)。中身を変えたら名前の版を上げます。server は長いキャッシュを付けて配るので、同じ名前のまま中身を変えると古いものが残ります
