# 検証用の VRM と VRMA の作り方

Issue #49 で、Tripo で作った猫のモデル (FBX) を Blender で検証用の VRM 1.0 に変換し、待機、手を振る、会釈の 3 つの VRM Animation (`.vrma`) を作りました。その手順と、確かめたことを書きます。作業は Claude Code に Blender をコマンドラインで操作させて行いました (2026-12-11)。

検証用の VRM は #46 の App で 2 体の猫を並べて動かすためだけのものです。共通素体 (本番のモデル) ではありません。

## できたもの

| ファイル | 中身 |
| --- | --- |
| `assets/avatars/runtime/test-v1.vrm` | 検証用の VRM 1.0。551 KB |
| `assets/avatars/motions/idle.vrma` | 待機。4 秒、ループする |
| `assets/avatars/motions/wave.vrma` | 右手を上げ、前腕を 2 回半振って下ろす。2.5 秒 |
| `assets/avatars/motions/bow.vrma` | 軽く会釈して戻る。2 秒 |
| `assets/avatars/scripts/prepare.py` | FBX を読み込み、ウェイトを直し、3 つのアクションを付けた `.blend` を作る |
| `assets/avatars/scripts/export_vrm.py` | その `.blend` から VRM と 3 つの VRMA を書き出す |

3 つの VRMA は 30 fps で、humanoid のボーンの回転だけを持ちます。表情、視線、SpringBone は入れていません。`wave` と `bow` の最初と最後の姿勢は `idle` の最初の姿勢と同じ (差は 0.1° 未満) なので、`idle` から切り替えて `idle` に戻せます。

## 元のデータ

Tripo から書き出した `alterneko_demo.zip` (FBX と 5 枚のテクスチャ) は、A 担当が Google Drive に置いています。FBX と `.blend` はリポジトリに入れていません (入れるかどうかは未決です)。

FBX を読み込んで調べた結果は次のとおりです。

| 項目 | 結果 |
| --- | --- |
| アーマチュア | Tripo の自動リグが入っている。ボーンは 55 本で、VRoid と同じ `J_Bip_*` の名前。指 (3 関節) と目 (`J_Adj_*_FaceEye`) もある |
| 基本の姿勢 | T ポーズ。腕は水平 |
| 向きと単位 | 正面は Blender の −Y (glTF と VRM では +Z)。単位は m で、cm の問題はない |
| 大きさ | 身長 約 1.0 m、腕を広げた幅 約 0.79 m |
| メッシュ | 1 つ。頂点 4,896、三角形 9,739。シェイプキーはない |
| マテリアル | 1 つ。basecolor (2048px)、metallic、roughness、normal (各 1024px) |

身長は Issue の目安 (1.4〜1.7 m) より低いですが、頭の大きいデフォルメの猫として自然な大きさなので、そのままにしました。App の側で拡大できます。

## 手順

### 1. 準備

- Blender 5.2.1 を使いました。VRM Add-on for Blender (4.10.5) は、Blender の公式の拡張機能のリポジトリから入れます。

  ```sh
  blender -c extension install -s --enable vrm
  ```

- Blender MCP は使っていません。Blender を `--background` で起動して Python のスクリプトを流すだけで足ります。手順がスクリプトに残るので、同じものを何度でも作り直せます。

### 2. `.blend` を作る (`prepare.py`)

```sh
blender --background --factory-startup --python assets/avatars/scripts/prepare.py -- <FBX のパス> <出力の .blend>
```

このスクリプトは次のことをします。

1. FBX を読み込み、アーマチュアを `Armature`、メッシュとマテリアルを `Body` という名前にする
2. テクスチャを basecolor だけにし、1024px に縮める。metallic、roughness、normal は捨てる
3. ウェイトを直す (下の「ウェイトの修正」)
4. `idle`、`wave`、`bow` の 3 つのアクションを 30 fps で付ける

三角形は 9,739 で、2 体並べても無理のない数なので減らしていません。

### 3. VRM と VRMA を書き出す (`export_vrm.py`)

```sh
blender --background <.blend> --python assets/avatars/scripts/export_vrm.py -- <出力のフォルダ>
```

このスクリプトは次のことをします。

1. VRM 1.0 にし、humanoid のボーンを VRM Add-on の自動の割り当てで埋める。`J_Bip_*` の名前から 52 本が割り当たる (必須のボーン、`upperChest`、`neck`、両肩、つま先、指)
2. 目のボーンは割り当てから外す。メッシュにウェイトがなく、回しても見た目が変わらないため、割り当てると視線が効くように見えてしまう
3. メタ情報を入れる (下の「メタ情報」)
4. マテリアルを Unlit (`KHR_materials_unlit`) にする
5. 基本の姿勢で VRM を書き出す
6. アクションを 1 つずつ選び、シーンのフレームの範囲をアクションに合わせて、`.vrma` を書き出す

同じ FBX から 2 つのスクリプトを流すと、バイト単位で同じファイルができることを確かめています。

## ウェイトの修正

Tripo の自動リグは、腕から離れた髪やパーカーの裾にも腕のボーンのウェイトを付けていました。腕のボーンから 0.45 m も離れた頂点もありました。そのまま腕を下ろしたり振ったりすると、体の横の髪が腕に引っ張られて破れます。

そこで、腕のボーン (肩から指先まで) の線分から 5 cm より離れた頂点は、腕のウェイトを胴のボーン (高さに応じて `UpperChest`、`Chest`、`Spine`、`Hips`) に移しました。5〜8 cm のあいだは距離に応じて少しずつ移し、8 cm より離れた頂点は全部を移します。2,743 個の頂点が対象になりました。

直したあと、`idle` の姿勢で 3 cm 以上動く頂点を数え、腕から 8 cm より離れた頂点に 1 つもないことを確かめました。腕を下ろすと、手が体の横の髪に少しめり込みます。検証用なので、そのままにしています。

## 3 つの動作

回転は、基本の姿勢 (T ポーズ) からの回転を、アーマチュアの空間の軸 (+Z が上、−Y が正面、+X が猫の左) で書いています。スクリプトでこれをボーンのローカルの軸に直してキーを打ちます。VRM の正規化した humanoid の空間と同じ考え方なので、VRMA にしたときに向きがずれません。

| 動作 | 中身 |
| --- | --- |
| 共通の姿勢 | 両腕を 66° 下ろし、前腕を少し曲げる。`idle` の最初、`wave` と `bow` の最初と最後の姿勢 |
| `idle` (120 フレーム) | 胸と肩が 2 回上下する (呼吸)。腰と背骨が左右に 1 回揺れる (重心の移動)。正弦波で作り、最初と最後のフレームを同じにしている |
| `wave` (75 フレーム) | 右腕を肩より少し上まで上げ、前腕を立てる。前腕を左右に 2 回半振る。手を上げるあいだは首を少し振る手のほうへかしげる |
| `bow` (60 フレーム) | 背骨、胸、首、頭を合わせて約 20° 前に倒し、少し止めて戻す |

振る手 (右) と会釈の深さは、レンダリングして見ながら決めました。A 担当が実際に見て変えてかまいません。変えるときは `prepare.py` の `wave_at` と `bow_at` を書き換え、2 つのスクリプトを流し直します。

## マテリアル

MToon と Unlit を three.js で比べ、Unlit にしました。Tripo の basecolor には陰影が焼き込まれていて、MToon では three.js の照明で肌と髪が暗く沈みました。Unlit ではテクスチャのとおりの色に見えます。

## メタ情報

| 項目 | 値 |
| --- | --- |
| 名前 | Alterneko test v1 |
| 作者 | もふもふすてっぷ |
| ライセンス | VRM Public License 1.0 の、いちばん狭い仮の値。アバターとして使えるのは作者だけ、個人の非営利、クレジットの表記が必要、再配布と改変は禁止 |

ライセンスは A 担当が決めるまでの仮の値です。決めたら `export_vrm.py` のメタ情報を書き換えて流し直します。

## 入れていないもの

- 表情。Tripo のモデルにはシェイプキーがないので、まばたきなどの表情は作っていません。VRM には中身の空の表情の枠だけが入ります
- 視線。目のボーンにウェイトがないため、LookAt は効きません
- SpringBone。髪やしっぽは揺れません

## 確かめたこと

three.js 0.187.0、`@pixiv/three-vrm` 3.6.1、`@pixiv/three-vrm-animation` 3.6.1 で、ヘッドレスの Chromium に読み込んで確かめました。

| 項目 | 結果 |
| --- | --- |
| 読み込み | VRM 1.0 として読める。コンソールのエラーはない |
| 向きと床 | 正面が +Z (つま先が +Z を向く)。足元が y = 0 |
| VRMA の当て方 | `createVRMAnimationClip` で 3 つとも当たる。NaN はない |
| 飛び | `idle` のループのつなぎ目の差は 0°。1 フレームでの回転の最大は `idle` 0.2°、`bow` 0.5°、`wave` 9.1° (手を振る速さで、飛びではない) |
| 見た目 | 手や首がおかしな向きに回らない |
| ほかの VRM | three-vrm のサンプルの `VRM1_Constraint_Twist_Sample.vrm` (身長 1.6 m) にも同じ 3 つの VRMA を当て、同じように動くことを確かめた |

`createVRMAnimationClip` は、`VRMLookAtQuaternionProxy` がないという警告を出します。App で VRMA を当てる前に `VRMLookAtQuaternionProxy` を作れば消えます (#46)。
