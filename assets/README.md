# assets

`apps/mcp-app` と `server` の両方から使う素材を置きます。

| フォルダ | 中身 |
| --- | --- |
| `avatars/runtime/` | 表示に使う `.vrm` |
| `avatars/motions/` | アバターに当てる VRM Animation (`.vrma`) |
| `avatars/scripts/` | 検証用の VRM と VRMA を作る Blender のスクリプト |
| `avatars/source/` | 編集元の `.vroid`。コミットしない |
| `brand/` | ロゴなど、作品の見た目に関わる素材 |

## アバター

`.vroid` (VRoid Studio の編集元) と `.vrm` (表示用) は別のファイルです。共通素体の `.vroid` はチーム内で保全しますが、公開や配布ができるかとライセンスが決まっていないので、このリポジトリには入れません (`.gitignore` で `*.vroid` を除外しています)。共有の場所はチームで決めます。

どのプリセットがどのアセットに対応するかは `avatars/manifest.json` に書きます。形は `packages/contracts` の `AvatarManifestSchema` で決めています。今の値は仮のもので、`default-v1.vrm` はまだありません (docs/decisions/004-avatar-manifest.md)。

## 検証用の VRM と VRMA

`avatars/runtime/test-v1.vrm` は、#46 の App で猫を表示して動かすための検証用の VRM です。共通素体ではありません。Tripo で作ったモデルの FBX を Blender で VRM 1.0 に変換しました。`avatars/motions/` の `idle.vrma` (待機)、`wave.vrma` (手を振る)、`bow.vrma` (会釈) は、同じ作業で作った VRM Animation です。humanoid のボーンだけを動かすので、ほかの VRM 1.0 にも当てられます。

作り方と確かめたことは [docs/task-force-A/test-vrm-conversion.md](../docs/task-force-A/test-vrm-conversion.md) にあります。元の FBX はリポジトリに入れていません。

Cloudflare Workers の静的アセットは 1 ファイル 25 MiB までです。試作で使った VRoid のサンプルは約 18.9 MB でした。
