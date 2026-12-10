# @alterneko/contracts (Task Force C)

A (`apps/mcp-app`) と B (`server`) が共通で使う型、zod のスキーマ、fixture です。ここが変わると A と B の両方に影響するので、変えるときは両方の担当者にレビューを頼んでください。

中身と未決の点は [docs/contracts.md](../../docs/contracts.md) にあります。いまの型は docs/context.md のスキーマ案をもとにしたものです。ID、テスト、マニフェストの ADR-001、003、004 は Proposed で、出会いの状態、発見、ツールと App に渡すデータの ADR-006〜009 は決まっています。

- `src/`: スキーマと型。`src/index.ts` から import する。MCP のツールごとのスキーマは `toolContracts` にある。ただし App が使わない会話のツール (`send_encounter_message`、`submit_discoveries`) の引数のスキーマは server の中にある (ADR-009)
- `fixtures/`: A と B が共通で使う JSON。`@alterneko/contracts/fixtures/discovery-collection.json` のように import できる。`show_discoveries` の結果の例は、発見が 2 件、1 件 (`-single`)、5 件 (`-five`) の 3 つ
- `tests/`: Vitest の契約テスト。`pnpm test` で実行する

このパッケージは A と B のどちらにも依存しません。DB の接続、Three.js の型、プロンプトの文字列はここに置きません。
