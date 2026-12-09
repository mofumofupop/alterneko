# assets

`apps/mcp-app` と `server` の両方から使う素材を置きます。

| フォルダ | 中身 |
| --- | --- |
| `avatars/runtime/` | 表示に使う `.vrm` |
| `avatars/source/` | 編集元の `.vroid`。コミットしない |
| `brand/` | ロゴなど、作品の見た目に関わる素材 |

## アバター

`.vroid` (VRoid Studio の編集元) と `.vrm` (表示用) は別のファイルです。共通素体の `.vroid` はチーム内で保全しますが、公開や配布ができるかとライセンスが決まっていないので、このリポジトリには入れません (`.gitignore` で `*.vroid` を除外しています)。共有の場所はチームで決めます。

どのプリセットがどのアセットに対応するかを書く `avatars/manifest.json` を置く予定です。中身は未決です (docs/contracts.md)。

Cloudflare Workers の静的アセットは 1 ファイル 25 MiB までです。試作で使った VRoid のサンプルは約 18.9 MB でした。
