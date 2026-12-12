# ADR-024: MCP App は three.js と three-vrm で猫を描き、動きは VRMA のファイルで付ける

- 日付: 2026-12-11
- ステータス: Proposed (モーションを VRMA にすることと、閉じた #36 を土台にせず main の雛形から作り直すことは、A 担当の usamimi39 が #46 の計画で決めた。画面を vanilla TypeScript で書くことは、#46 の PR のレビューで確かめる)
- 背景: [architecture.md](../architecture.md) では、three.js、`@pixiv/three-vrm`、`@modelcontextprotocol/ext-apps` が候補のままだった。main の `apps/mcp-app` は `export {};` だけで、ホストと初期化をしないので ChatGPT でタイムアウトしていた (#41)。#36 の実証実験は、しぐさをコードでボーンを回して作り、ローカルに残して閉じた。[ADR-015](015-app-welcome-home.md) の「ただいま」の場面を、本人の猫と相手の猫の 2 体で最小の形にする (#46)
- 選択肢:
  - 動き: コードでボーンを回す / VRMA (`@pixiv/three-vrm-animation`) / VMD (MMD のモーション) を読んで VRM のボーンに当てる
  - 画面: React / フレームワークを使わない TypeScript (vanilla)
  - 何体も出すとき: 体ごとに VRM を取得する / 1 回だけ取得し、体ごとに parse する / 1 体を `clone()` する
  - VRM と VRMA の届け方: ビルドした HTML に埋め込む / 外から取得する
  - VRM の中の画像の読み方: GLTFLoader の既定 (blob: の URL) / バイト列から直接 `createImageBitmap`
- 決定:
  - 動きは VRMA のファイルで付ける。役割 (`idle`、`wave`、`bow`) ごとに 1 つのファイルを持ち、2 体で使い回す。ファイルは #49 で作り、`avatars/motions/<役割>.vrma` に置く
  - VRMA が読めないときは、腕を下ろした静止の姿勢で立たせる。T ポーズのままにしない
  - 3D は three.js 0.187、`@pixiv/three-vrm` 3.6.1、`@pixiv/three-vrm-animation` 3.6.1。ホストとのやりとりは `@modelcontextprotocol/ext-apps` 2.0.4 の `App` だけを使う
  - 画面は vanilla TypeScript で書く
  - 同じ URL の VRM は 1 回だけ取得し、同じ ArrayBuffer を体の数だけ parse する。VRMA は 1 つの URL につき 1 回だけ parse し、体ごとにクリップを作る
  - VRM と VRMA は HTML に埋め込まず、外から取得する。取得元は [ADR-025](025-self-made-assets-from-server.md) の順に決める (#55)
    1. server が App の HTML に書き込んだ origin (`<meta name="alterneko-asset-origin">`、name は contracts の `ASSET_ORIGIN_META_NAME`)。ホストの CSP の `connectDomains` にも server が同じ origin を入れる
    2. ビルド時の `VITE_AVATAR_URL` (ブラウザで直接開く開発のため)
    3. 開発サーバーで開いたときは、開発サーバー自身
    4. どれもなければ取得せず、シルエットで出す
  - VRM は `<取得元>/<マニフェストの asset>`、VRMA は `<取得元>/avatars/motions/<役割>.vrma` から取得する
  - VRM の中の画像は、blob: の URL を作らずにバイト列から `createImageBitmap` で読む。GLTFLoader の既定の読み方は blob: の URL を fetch するので、ホストの既定の CSP (`connect-src` は `connectDomains` だけ、`img-src` は `'self'` と `data:` だけ) ではテクスチャが付かない (#55 で確かめた)
  - 開発サーバー (5174) は、リポジトリの `assets/avatars/` を `/avatars/` で配る
  - 猫はワールド ([ADR-029](029-app-world-floating-stage.md)。もとは #51 の [ADR-026](026-app-world-daytime.md)) に立たせる。立つ場所、カメラの位置と画角、足元の影はワールドが決める
- 理由: VRMA は three-vrm と同じ pixiv の実装で、版もそろう。humanoid のボーンで動きを持つので、検証用の VRM (#49) から共通素体に替えても同じファイルを使える見込み。コードでボーンを回すより、動きの調整をコードの外 (Blender) でできる。VMD は MMD のボーン名と座標系を VRM に合わせる変換と IK を自前で書く必要があり、配布できるモーションの権利も別に確かめる必要がある。画面は発見の文章と見出しだけで小さく、React を足すとコードフリーズ (2026-12-12) の前に依存とビルドの設定が増える。three-vrm の VRM は `clone()` すると SpringBone やボーンの参照が壊れやすいので、parse し直すほうが確実
- 代償: 画像の読み方は、GLTFLoader が KTX2 の画像に使う道 (`isKTX2Loader` の印がある loader に bufferView のバイト列を渡す) を借りているので、three.js の版を上げたときに確かめ直す。VRMA のファイルを作るまで動きを確かめられない (#49)。VRMA を足すたびに、取得するファイルと CSP の対象が増える。parse し直すので、体が増えると組み立ての時間とテクスチャのメモリが増える (いまはテクスチャを体ごとに持つ)。画面が複雑になると、DOM を組み立てるコードが増える
- 次に検証すること: ローカルのホスト (L1) と、Claude と ChatGPT (L2) で、初期化してから 2 体が出るか (#41、#39)。ヘッドレスの Chromium で、MCP Apps の既定の CSP を `<meta>` で再現し、別の origin から開いた App が server の VRM と VRMA を取得して、テクスチャ付きの 2 体が手を振るところまでは確かめた (#55)。実機の fps。5 体に増やしたときの重さ
