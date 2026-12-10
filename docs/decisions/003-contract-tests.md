# ADR-003: 契約テストは Vitest で fixture を検証する

- 日付: 2026-12-09
- ステータス: Proposed (まろん｡が選んだ案。設計会議で確定する)
- 背景: context.md 11 は、A と B が同じ fixture を使い、契約テストを両側で通すことを求めている。テストランナーは決まっていなかった
- 選択肢:
  - A. Vitest
  - B. `node:test`
  - C. 今回はテストを書かない
- 決定: A。`packages/contracts` に Vitest を入れ、ルートの `pnpm test` と CI で実行する
- 理由: リポジトリで Vite を使っているので設定を足さずに動く。TypeScript と JSON の import をそのまま扱える
- 代償: devDependencies が増える
- 次に検証すること: `server` と `apps/mcp-app` のテストも同じランナーにするか

fixture は `happy-path.json`、`no-discovery.json`、`invalid-reference.json` の 3 つ (context.md 11-1 の必須分) を置いた。 [ADR-008](008-app-shows-discoveries.md) で `EncounterScene` を消したので、いまの fixture は `discovery-collection.json` だけになった。
