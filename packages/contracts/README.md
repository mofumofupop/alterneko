# @alterneko/contracts (Task Force C)

A (`apps/mcp-app`) と B (`server`) が共通で使う型、zod のスキーマ、fixture です。ここが変わると A と B の両方に影響するので、変えるときは両方の担当者にレビューを頼んでください。

中身と未決の点は [docs/contracts.md](../../docs/contracts.md) にあります。いまの型は docs/context.md のスキーマ案をもとにしたもので、docs/decisions/ の ADR はどれも Proposed です。

- `src/`: スキーマと型。`src/index.ts` から import する
- `fixtures/`: A と B が共通で使う `EncounterScene` の JSON。`@alterneko/contracts/fixtures/happy-path.json` のように import できる
- `tests/`: Vitest の契約テスト。`pnpm test` で実行する

このパッケージは A と B のどちらにも依存しません。DB の接続、Three.js の型、プロンプトの文字列はここに置きません。
