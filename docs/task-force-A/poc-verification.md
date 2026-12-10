# MCP App の実証実験の計画と結果

Task Force A の実証実験で、MCP App の中で 3D の猫を呼び出して動かせるかを確かめます。技術の選定は [ADR-019](../decisions/019-mcp-app-stack.md)、場面の流れの案は [handoff-2026-12-10.md](handoff-2026-12-10.md) にあります。2026-12-11 に A 担当の usamimi39 と Claude Code で書きました。

## 段階

| 段階 | どこで | VRM | 確かめること |
| --- | --- | --- | --- |
| L0 | ブラウザで `apps/mcp-app` の開発サーバーを直接開く | キプフェル (ローカルだけ) か、VRM Public License のサンプル | 見た目、演出、重さ、失敗したときの表示 |
| L1 | MCPJam か ext-apps の `basic-host` を、ローカルの `pnpm dev` の server につなぐ | キプフェル (ローカルだけ) | `ontoolresult` から表示までの流れ、CSP、表示モード |
| L2 | ブランチのプレビューにデプロイし、Claude と ChatGPT のコネクタで開く | VRM Public License のサンプルか、独自のモデル | 本物のホストの iframe、高さ、CSP、全画面、モバイル、キャッシュ |

- キプフェルは研究と検証のためだけに使う。プレビューや本番にデプロイすると、だれでも取れる URL で配信されて再配布になるので、L2 では使わない ([poc-vrm-conversion.md](poc-vrm-conversion.md))
- Claude Code はターミナルで動くので、MCP Apps のビューを描けない。ツールの結果のテキストと `structuredContent` を確かめるのには使える
- claude.ai のカスタムコネクタは Anthropic のクラウドから server につなぐので、localhost には届かない
- Claude Desktop から `mcp-remote` でローカルの server につないだときに、ビューが描かれるかは未確認

## L0 のやり方

```sh
pnpm --filter @alterneko/mcp-app dev
```

開発サーバーは、gitignore した `apps/mcp-app/.local/kipfel-poc.vrm` を既定で読みます。ホストの外で開いたときは、contracts の fixture を使い、URL パラメーターで切り替えます。ホストの中では fixture を使いません。

| パラメーター | 内容 |
| --- | --- |
| `fixture=single` / `two` / `five` | contracts の fixture (1 件、2 件、5 件)。省くと `single` |
| `fixture=invalid` | スキーマに合わない入力。文章の場所に理由だけが出る |
| `fixture=unknown-preset` | マニフェストにないプリセット。グレーで「まだ知らない姿の子」と出る |
| `vrm=<URL>` | 読む VRM。`vrm=none` で VRM を読まずにシルエットにする |
| `debug` | fps、ドローコール、三角形、テクスチャの数、VRM の取得と組み立ての時間を出す。ホストの中では Shift+D で出す |
| `stress=<数>` | 負荷テスト用に、奥に猫を足す (最大 12)。本物の発見とは関係ない |
| `acc=cap,bag` / `acc=all` | アクセサリーの表示を上書きする |
| `h=<px>` | 舞台の高さ (200〜720、既定 380) |

例: `http://localhost:5174/?fixture=five&debug` (server の `cf dev` が 5173 を使うので、ビューは 5174)

## 作ったもの

| 場面 | 3D | HTML |
| --- | --- | --- |
| ① ただいま | 本人の猫がこちらを向いて手を振る。相手の猫は奥に並んでこちらを向く | 「〇人と出会って、〇つ持ち帰ったよ」。3D を待たずに出す |
| ② 一覧 (2 件以上) | 本人の猫が奥の相手のほうを向く | 発見のカード (相手の外見のバッジとタイトル) |
| ③ 選ぶ | 選んだ相手が一歩前に出て会釈し、こちらを見る。本人の猫はその相手を見る | 詳細に入れ替わる。カードのほか、奥の猫をクリックしても選べる |
| ④ 詳細 | 「あなたにとっては？」を押すと、本人の猫がこちらへ振り返る | `content` は「〇〇の子のお話から」、`relevance` は「あなたにとって」と段を分ける。‹ › と ← / → で次の発見、Esc か「← 一覧」で戻る |

- 1 件のときは ② を飛ばし、① から ④ に進む
- 本人の猫は `viewerAvatar`、相手の猫は `sourceAvatar` の `appearancePresetId` をマニフェストで引いて描く。名前に `fur` を含むマテリアルにプリセットの色を掛け、`acc_<id>` のメッシュをプリセットのアクセサリーに合わせて出し入れする
- 色 ID から実際の色への対応は、いまは App のコード (`apps/mcp-app/src/avatar/appearance.ts`) にある。マニフェストに移すかは未決 (ADR-004)
- 相手の猫に吹き出しでしゃべらせない。手を振る、会釈するといった動きは「ただいま」の象徴的な演出で、会話の再生ではない
- `prefers-reduced-motion` のときは、しぐさを出さず、向きと位置をすぐに切り替える

## L0 の結果 (2026-12-11)

ヘッドレスの Chromium (WebGL は SwiftShader のソフトウェア描画) で確かめた。fps は実機の目安にならない。キプフェルは、見た目を AI に渡さないよう、計測の数字だけを取った。見た目は usamimi39 が自分のブラウザで確かめる。

| 確かめたこと | 結果 |
| --- | --- |
| ビルドした 1 つの HTML の大きさ | 1.04 MB (gzip 264 KB)。three.js、three-vrm、ext-apps、zod を含む。VRM は入っていない |
| キプフェルの取得と組み立て | 3.71 MB。組み立ては 1 体あたり 50〜315 ms。コンソールにエラーなし |
| キプフェル 2 体 (1 件) | ドローコール 7、三角形 約 36k、テクスチャ 9 |
| キプフェル 6 体 (5 件) | ドローコール 19、三角形 約 108k、テクスチャ 21。30 枚のテクスチャを使い回した |
| サンプル VRM (10.3 MB) 6 体 | ドローコール 121、三角形 約 421k。キプフェルより大幅に重い |
| ① ただいま → ④ 詳細、手を振る、会釈、振り返る | サンプル VRM で動いた |
| 舞台が画面の外に出たとき | 描画が止まる (`IntersectionObserver` と `visibilitychange`) |
| VRM が読めないとき | プリセットの色のシルエットになり、文章は変わらない |
| データがスキーマに合わないとき | 舞台を出さず、「発見のデータを読めませんでした」だけを出す |

## まだ確かめていないこと

- 実機 (デスクトップとモバイル) の fps とメモリ。6 体で 30 fps を保てるか
- 6 体でテクスチャの数が 21 まで増える理由。名前のないテクスチャか、MToon のアウトラインの分かを調べる
- 本人の猫の振り返りが気持ちよいか。カメラの位置と、猫の並べ方
- L1 と L2 のすべて
  - L1 には、server に `ui://alterneko/discoveries` のリソースを登録する必要がある (#11)
  - L2 には、さらに VRM の配信 (静的なアセットか別の配信元) と CSP の `connectDomains` が要る

## #11 で B と決めること

- ビルドした `apps/mcp-app/dist/index.html` を server にどう取り込むか
- VRM をどこから配るか、App が URL をどう知るか。`DiscoveryCollection` は strict なので URL を入れる場所がない。候補は次の 3 つ
  - ビルド時の `VITE_AVATAR_URL`
  - server がリソースの HTML を返すときに差し込む
  - ツールの結果の `_meta` で渡す
- リソースの URI のバージョン。ホストがビューをキャッシュするので、ビューを変えたら URI を変える必要がある (試作の GUIDE.md)
