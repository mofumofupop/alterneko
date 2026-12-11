# docs

チームのメンバーと、メンバーが使う AI (Claude、ChatGPT、Codex など) に渡すための共有コンテキストです。作業を始める前にここを読めば、プロダクトの方針と決まったことがわかるようにします。

いちばん優先するのは [context.md](context.md) です。2026-12-09 夜の全体設計会議のためにおんねないがまとめた引き継ぎ資料で、ほかのファイルと食い違ったら context.md に合わせます。ただし context.md のサンプルコード、ファイル名、スキーマ、DB テーブルは「未確定案」と明記されています。決まったものは [decisions/](decisions/README.md) に記録し、ほかのファイルにも反映します。

| ファイル | 内容 |
| --- | --- |
| [context.md](context.md) | 設計会議のための引き継ぎ資料。背景、構成案、スキーマ案、未決の論点 |
| [product.md](product.md) | 何を届けるか、体験の核、MVP の範囲 |
| [architecture.md](architecture.md) | Task Force A / B / C の分け方と、このリポジトリのフォルダとの対応 |
| [development.md](development.md) | フォルダ構成、セットアップとコマンド、PR までの流れ |
| [contracts.md](contracts.md) | `packages/contracts` に置いた型と、未決の点 |
| [decisions/](decisions/README.md) | 決定の記録 (ADR) |
| [task-force-A/](task-force-A/handoff-2026-12-10.md) | Task Force A のブリーフと引き継ぎ。App の画面の案と、次にやること |
| [schedule.md](schedule.md) | 提出の締め切り、発表、開発の日程案 |
| [demo.md](demo.md) | 発表のデモの手順。チームのメンバーが相手役の猫を動かす (ADR-022 の案) |
| [glossary.md](glossary.md) | チーム内で使う言葉 |
| [sources.md](sources.md) | 元の議論や資料の置き場所 |

## 更新のルール

- 決まったことだけを書きます。検討中のことは「未決」と明記して書きます。
- 決まった日付と、どこで決まったか (Discord のチャンネル、Issue、PR) を添えます。
- 内容が古くなったら書き換えます。履歴は git に残るので、古い内容を残しておく必要はありません。
- このリポジトリは公開されています。個人の連絡先、トークン、非公開の会話をそのまま貼らないでください。
