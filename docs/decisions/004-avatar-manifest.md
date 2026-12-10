# ADR-004: 使えるプリセットは静的なマニフェストで決める

- 日付: 2026-12-09
- ステータス: Proposed (形だけを決めた。中身は共通素体ができてから決める)。マニフェストの形は [ADR-008](008-app-shows-discoveries.md) で、名前付きのプリセットを並べる形に変えた
- 背景: `colorId: "blue"` のような ID だけでは、どのモデルのどのアセットに当てはめるかが分からない (context.md 6-7)。外見は AI に任意に作らせず、許可されたプリセットに限る方針 (context.md 5-1)
- 選択肢:
  - A. プリセットの定義を DB に置く
  - B. `assets/avatars/manifest.json` に静的に置く
- 決定: B。素体ごとに `.vrm` のパス、使える `variantIds`、`colorIds`、`accessoryIds` を書く。`createAvatarPresetSchema(manifest)` で、許可された組み合わせだけを通すスキーマを作る
- 理由: プリセットはチームが制作時に用意するもので、ユーザーが増やすものではない。A は DB を待たずにマニフェストを読める
- 代償: プリセットを増やすたびにデプロイが要る
- 次に検証すること: 素体とパーツの実際の数。色をマテリアルにどう当てはめるかを、マニフェストに書くか MCP App のコードに書くか

今の `manifest.json` の値は context.md 5-4 の例から取った仮のもので、`default-v1.vrm` はまだない。
