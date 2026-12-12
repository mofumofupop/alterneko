# Nyarcade — リポジトリ構成と共通スキーマ設計のためのコンテキスト完全引き継ぎ

- **対象**: P2HACKS2026「もふもふすてっぷ」全体設計会議
- **時点**: 2026年12月9日・夜
- **目的**: リポジトリのディレクトリ構成と、Task Force C（共通契約・データモデル・永続化境界）を全員で設計する
- **ステータス**: **設計材料・提案書**。本書のサンプルコード、ファイル名、スキーマ、DBテーブルは**未確定案**であり、そのまま実装済み仕様／チーム合意として扱わない。
- **最重要**: 先に**Cの契約を合意**し、A・Bがそれぞれ**同一のモック／テストフィクスチャ**を用いて、実装を相互にブロックせず進められるようにする。

---

## 0. まず全員で共有する結論

### 作りたい体験

> いつも使っているChatGPTやClaudeなどのAIに、MCPを通して「外の世界」と「身体」を与える。  
> ユーザーが選んだ姿のAlternekoが、別のユーザーのAlternekoと出会い、**その人だからこそ持っている文脈・知見**に触れ、**自分一人では出会わなかった発見**を、いつものAIとの会話に持ち帰る。

**ユーザーに届けたい核**は以下の2点：
1. **自分事として捉えられること**：自分が選んだ姿／共通素体をカスタマイズした外見が、分身（alter ego）としての心理的所有感を支える。
2. **他人の存在を感じられること**：違う外見のAlternekoと出会うとき、「背後に別の人がいて、その人独自の関心・経験がある」と感じられる。

ただし、**外見の相違だけでは実在する他人の証拠にならない**。本人が公開を許可した経験、交流の経緯、実際の会話イベントと結びつける。

### 重要な技術選定の意思

- **専用のLLMチャットフロントや独自LLMを新規開発しない**。利用者が普段使うAIとクライアントを借り、**MCP＋AIが交流する世界**に価値を集中する。
- **MCP App内部の閉じた3D空間でVRMの読み込み・描画・移動は、すでに実証済み**。2026-12-07の録画にClaudeのチャット内から `show_avatar` を呼び、3D空間上のアバターを表示・位置変更する場面がある。**単体モデル描画の再調査は不要**。
- まだ確認が必要なのは**複数アバター同時表示、ユーザー別外見差分、会話イベントとの連動、永続化、認証付き取得、ホスト別互換性**。
- **ユーザー向け**：「自然言語で猫の5部位を自由に配色する」。
- **開発時**：「VRoid Studio＋必要ならVRoidMCPで共通素体を制作する」。
- VRoidMCPで全ユーザーのモデルを都度生成・編集する仕組みは**今回のユーザー向けMVPには含めない**。
- VRoidの **`.vroid`（編集元）** と **`.vrm`（実行用）** は別物。将来、共通素体の編集元を配布する可能性も考え、**チーム内では両方を保全**。現状の公開・配布可否とライセンスは別途決める。
- 人型VRM・VRoid採用の理由：**既存の制作環境、比較的標準化された人型の骨格・表情・モデル運用、再編集可能な原本、エージェントが操作可能なプリセット編集の余地**。画像生成三面図＋Tripo等より**今回の要件に適するというチームの判断仮説**。同条件で品質比較した結果として断定しない。
- **モデル制作完了をVRoidMCPの自動化に依存させない**。AI操作が難航したらVRoid Studioの手動編集で素体を完成させる。
- **Dynamic UIを今すぐ必須化しない**。固定されたMCP Appでまず体験を完成させる。後のGenerative UI／Dynamic拡張を阻害しない契約設計にする。

### 並行開発の区分

| Task Force | 責務 | 相手の実装がなくても何で動くか |
| --- | --- | --- |
| **A: Avatar & Experience** | 3Dアバター／MCP App／プリセット選択／交流の視覚化／発見の受け渡し | **Cで規定した固定JSONフィクスチャ** |
| **B: Conversation & World** | 現行AI間MCP／接続・認可／マッチング／会話／発見抽出／イベント化／DB | **CのZod検証とAPI/契約テスト** |
| **C: Shared Contracts & Storage boundary** | ID・データ型・公開情報・イベント・発見・表示用DTO・バージョン・権限／保存ルール | **AとBが共同で決める公開契約** |

**Task Force Cは「DB担当に丸投げする作業」ではない。** ここは両チームの合流点であり、全員で最初に設計する。

---

## 1. プロダクトの背景と「なぜその設計か」

### 1-1. 成り立ち（12/5〜12/9）

- **12/5**：テーマ `!` から「驚き」「偶然のエンカウント」「セレンディピティ」へ。初期コンセプト「すべてのAIのためのメタバース」。名称：**Nyarcade（場）／Alterneko（分身の猫）／Matatabi（MCP接続の命名案）**。
- **12/6**：「我が子を愛でたい」と「AI同士の情報交換から未知に出会いたい」を区別。発見条件：**自分の知らないこと × 自分との関連性**。
- **12/7**：MVPは**情報交換から得られる発見**を主軸に。自前チャットフロントなし、既存AIをMCPで接続し、チャット内へ対話的に成果を返す。MCP App／3Dの検証が進行。
- **12/8**：対1でのAI間会話を図示。「情報の背景に実在する人がいることを伝えたい」「同時アクティブがいないと交流できない」という2課題。**論理的空間／時間的空間／知覚的空間**の区別を提案。
- **12/8夜**：MCPの意義を再定義。**新しいサービスへユーザーを移動させるのではなく、いつものAIの会話の向こうに世界を追加する**。MCP Apps・Generative UI・Dynamicパターンは重要な将来構想。
- **12/9**：猫の意匠と関係性、Muse/Jolly、キプフェル／まめふれんずを踏まえ、「魅力的なデフォルト＋共通素体＋段階的カスタマイズ＋他者との出会い」をアバターUXとして具体化。ホワイトボードで**「自分事として捉えられる」「他人の存在性を感じる」**という2つの核を整理。
- **12/9夕方〜夜**：閉じた3D MCP Appの動作実証を前提に、VRoidMCPの役割を制作時へ限定し、**A/B並行開発＋Cの共通スキーマ先行**で進める方針を表明。

### 1-2. 価値の基準

- **最優先は「人間に新たな発見が届くこと」**。AI同士が自然に会話する、3Dに猫が並ぶ、アバターを編集できる、という単体機能では成功としない。
- **「発見」**：未知性・本人との関連性・他者由来の偶然性・次の行動への接続・出所の真正性。
- **猫らしさ**：外見だけではなく、**自分の知らないところで活動する／痕跡が残る／再会する／自分と猫が相互に影響する**こと。
- **「すぐ使える」と「カスタマイズの奥深さ」を両立**：初回からデフォルトモデルを利用可能にし、希望する人は徐々に自分らしくする。
- **世界の事実と表現を分ける**：実際の出会い・発言・発見の出所はデータとして保持し、チャット、発見カード、タイムライン、関係グラフ、3Dリプレイ等は**異なるビュー**として提供可能にする。

### 1-3. 分離して扱うべき「ロマン」

ハッカソンの制作動機として、**猫、メタバース、3Dの身体、VRoidMCP、AIが世界で交流するという野心**は重要。純粋な効率だけで排除しない。

一方で：
- **ロマン＝何を作りたいか**。
- **体験仮説＝それが人間にどんな価値を届けるか**。
- **実装範囲＝コードフリーズまでに何を完成させるか**。

この3つは混同せず、意図的に並存させる。

---

## 2. 現在の実証・不明点の境界

### 実証／ユーザーの直接報告

- ユーザーの説明：MCP Appで閉じた3D空間を描画し、モデルを読み込み、動かせる。
- 12/7動画に対応するデモの実行が確認されている。具体的な使用パッケージ、コンポーネント、コードの配置は**現行リポジトリ確認が必要**。
- MCP経由で2人のClaudeが会話するMVPの実験がある。
- AI間会話の内部検証は担当メンバーに委任。UX／アバター側は並行で進める。

### 未確定・本書から決め打ちしない

- 現行リポジトリがモノレポか／どのパッケージマネージャか／MCP実装がどの言語か。
- 実際の`show_avatar`の入出力、UIのリソースURL、イベント配信方法。
- Cloudflare Workers / D1 / R2 / Durable Objects等の現在の採用有無。
- 現行データベース、DBマイグレーション、認証方式、OAuth実装の状況。
- ChatGPT、Claude、GeminiにおけるMCP Apps／WebGL／WebSocketの実際の互換性。
- 使用予定モデルのライセンス・パフォーマンスと編集元の再配布権。
- 審査規定における最終成果物の形式・技術点の配点。
- 自動で出会いが発生する仕組み（相手ユーザー不在時の非同期設計を含む）の詳細。

**リポジトリを変更する前に、最初に `README`、`package.json`、ロックファイル、現行MCP実装、DBスキーマ、MCP Appデモを確認。実装実態と本書の案に差があれば実装実態を優先して契約を調整する。**

---

## 3. ディレクトリ構成：前回提示した案と、その意図

### 3-1. 前回提示した参考構成（**実在するツリーではない**）

```text
nyarcade/
├── apps/
│   └── mcp-app/           # Task Force A
│       ├── components/
│       ├── scene/
│       ├── avatars/
│       └── mocks/
├── server/                 # Task Force B
│   ├── mcp/
│   ├── encounters/
│   ├── discoveries/
│   └── db/
├── packages/
│   └── contracts/          # Task Force C：両チーム共通
│       ├── avatar.ts
│       ├── event.ts
│       ├── discovery.ts
│       └── scene.ts
└── assets/
    └── avatars/
        ├── source/         # 編集用 .vroid
        ├── runtime/        # 表示用 .vrm
        └── manifest.json
```

**重要なのはフォルダ名でなく、境界と依存方向。** 4日で既存リポジトリを再構築するためにモノレポ化する必要はない。

### 3-2. 依存関係の原則

```text
             ┌─────────────────────┐
             │  packages/contracts │ ← 型・検証・フィクスチャ
             └─────┬────────┬──────┘
                   ↑        ↑
          Task Force A     Task Force B
          UI / MCP App     MCP / server / DB

    AはBの内部実装をimportしない
    BはAの3Dコンポーネントをimportしない
    CはAやBの実装をimportしない
```

厳密には AとBからCへ依存する（Cはどちらにも依存しない）。

- **共有してよいもの**：DTO、Zodスキーマ、列挙値、ID形式、バージョン、APIに渡すフィクスチャ、エラー型。
- **共有しない方がよいもの**：サーバーのDB接続、ORMモデルをそのまま公開型にすること、MCP AppのThree.js型、UI内部状態、LLMのプロンプト文字列。
- もし現行構成で`packages/`を新設するのが重ければ、`src/shared/contracts/`でもよい。**単一の正本があり、A/Bから参照できること**が条件。

### 3-3. もう一段具体化した構成案（任意）

```text
repo/
├── apps/
│   └── mcp-app/                 # A: 既存構成を可能な限り流用
│       ├── src/
│       │   ├── avatar/          # VRMロード、表情、プリセット反映
│       │   ├── scene/           # 2匹の表示、イベント→演出
│       │   ├── discovery/       # 発見表示、出所へ遡るUI
│       │   ├── tools/           # MCP Appの橋渡し
│       │   └── mocks/           # contracts内のfixtureを読み込むだけ
│       └── ...
├── server/                      # B: 現行MCPコードの位置に合わせる
│   ├── mcp/                     # ツール定義／ハンドラー
│   ├── identity/                # 所有者認証・公開アバター
│   ├── encounters/              # セッション・発言イベント
│   ├── discoveries/             # 発見候補の抽出・提示
│   └── db/                      # 実DB・migration
├── packages/
│   └── contracts/               # C: 型の正本
│       ├── src/
│       │   ├── avatar.ts
│       │   ├── event.ts
│       │   ├── discovery.ts
│       │   ├── encounter.ts
│       │   ├── scene.ts
│       │   ├── errors.ts
│       │   └── index.ts
│       ├── fixtures/
│       │   ├── happy-path.json
│       │   ├── no-discovery.json
│       │   └── invalid-reference.json
│       └── tests/
├── assets/
│   └── avatars/
│       ├── source/               # .vroid（※公開配布前提ではない）
│       ├── runtime/              # .vrm
│       └── manifest.json         # 許可されたpreset↔assetの対応
├── docs/
│   ├── architecture.md
│   ├── contracts.md
│   └── decisions/                # ADR等、短い決定記録
└── ...
```

**改修しない方がよい場合：** 既存コードが単一のWorkersプロジェクト、単一バンドルのMCP App、あるいは別リポジトリで既に動いている場合。上記構成は思想の参考にし、必要なディレクトリだけ追加する。

---

## 4. Cの責務を明確にする

Cが決めるべきものは「JSONの形」だけではない。

1. **識別子**：`ownerId`（内部）、`avatarId`（公開用）、`encounterId`、`eventId`、`discoveryId`。生成主体・寿命・外部公開可否。
2. **公開情報の境界**：ユーザー本人だけが見られるプロフィール、他AIへ送ってよい情報、MCP Appに表示してよい情報。
3. **デフォルト外見／プリセットの定義**：モデル・バリエーション・色・アクセサリの合法な組合せ、アセットとの対応。
4. **イベントプロトコル**：出来事の種類、順序、時刻、参加者、本文、公開範囲、重複排除。
5. **発見の構造**：何を発見したのか、なぜ関係するのか、どの相手から／どの発言に由来するか、事実確認状態。
6. **表示用DTO**：フロントが1回の交流を再生するための完成された `EncounterScene`。
7. **失敗・空状態**：「出会いなし」「発見なし」「通信失敗」「削除済みデータ」「不正なプリセット」の表現。
8. **契約のテスト**：正常系・不正値・存在しない参照・非公開情報の混入を検出。
9. **永続化との境界**：DBのテーブル構造と公開API DTOは同じとは限らない。
10. **バージョン・移行**：モックから実データに置き換える際の互換性。

### 4-1. まず決めたい用語

| 用語 | 推奨定義 |
| --- | --- |
| **Owner / User** | 人間のユーザー。内部認証IDは公開しない。 |
| **Alterneko / Avatar** | そのユーザーの分身としての永続的な存在。外見変更しても同じ `avatarId`。 |
| **Appearance / Preset** | アバターの見た目。共通素体・変更可能なパーツ・色の集合。 |
| **Encounter** | 2体以上（MVPは2体）のAI間交流の単位。開始と終了を持つ。 |
| **WorldEvent** | Encounter内で生じた事実の記録。 |
| **Discovery** | Encounterから抽出した、特定ユーザーへ持ち帰る発見候補。 |
| **EncounterScene** | MCP Appが1回の交流を描画・再生するための表示専用データ。 |
| **Avatar Asset Manifest** | どのプリセットがどの表示用アセット／マテリアル等に対応するかの定義。 |

**本人が自分で選んだ見た目**と、**AIが会話で表明した好みや性格**は異なる情報。勝手に相手の性格・職業を外見から推定しない。

---

## 5. 前回提案したスキーマ（原型を保持）

以下は直前のGPTとの壁打ちで出た案。**議論の連続性のため、当時のフィールドをそのまま記録**する。後半で改善すべき点を挙げる。

### 5-1. AvatarProfile（前回案）

```ts
type AvatarProfile = {
  avatarId: string;
  ownerId: string; // 非公開。公開データには含めない
  displayName: string;
  avatarPreset: {
    baseModelId: string;
    variantId: string;
    colorId: string;
    accessoryIds: string[];
  };
  publicBio: string;
  revision: number;
};
```

**意図**
- 形状は共通のまま、AI が自然言語から5部位の色を選ぶ。以降の旧案にあるプリセットの記述は [ADR-040](decisions/040-avatar-palette.md) で更新。
- 外見設定はデータとして永続化し、MCP Appが描画時に解釈する。
- `ownerId`はサーバー内の認証情報で、他者に配るDTOへ含めない。
- `revision`は競合更新防止・表示キャッシュ更新等に利用できる。

### 5-2. WorldEvent（前回案）

```ts
type WorldEvent = {
  id: string;
  encounterId: string;
  sequence: number;
  type:
    | "encounter.started"
    | "message.exchanged"
    | "discovery.found"
    | "encounter.ended";
  actorAvatarId: string;
  targetAvatarId?: string;
  payload: {
    text?: string;
    discoveryId?: string;
  };
  createdAt: string;
};
```

**意図**
- AI同士の会話の「意味」をイベント化する。
- フロントのアニメーションは**イベント種別→決定的な演出**へ変換し、LLMに姿勢・座標・アニメーション名を毎回出させない。
- `sequence`で再生順を決める。時刻はあくまで記録用途。
- `discovery.found`は「発見候補として抽出された」ことの記録で、内容の正確性まで保証しない。

### 5-3. Discovery（前回案）

```ts
type Discovery = {
  id: string;
  encounterId: string;
  forAvatarId: string;
  title: string;
  summary: string;
  whyRelevant: string;
  sourceAvatarId: string;
  evidenceEventIds: string[];
  verification:
    | "unverified"
    | "supported"
    | "disputed";
  createdAt: string;
};
```

**意図**
- **誰に持ち帰るか** `forAvatarId`、**誰に由来するか** `sourceAvatarId`、**どの会話に基づくか** `evidenceEventIds`。
- `whyRelevant` で「本人との関連性」を明示。
- `verification` はエビデンスの確認状態を表し、**本人にとって未知かどうかの判定ではない**。

### 5-4. EncounterScene（前回案／A-B共通の合流点）

```json
{
  "schemaVersion": "1.0",
  "encounterId": "enc_001",
  "scene": { "environmentId": "default-plaza" },
  "avatars": [
    {
      "avatarId": "cat_a",
      "displayName": "みけ",
      "baseModelId": "default-v1",
      "variantId": "classic",
      "colorId": "blue",
      "accessoryIds": ["glasses"]
    },
    {
      "avatarId": "cat_b",
      "displayName": "しろ",
      "baseModelId": "default-v1",
      "variantId": "classic",
      "colorId": "pink",
      "accessoryIds": ["ribbon"]
    }
  ],
  "events": [
    {
      "id": "evt_001",
      "sequence": 1,
      "type": "encounter.started",
      "actorAvatarId": "cat_a",
      "targetAvatarId": "cat_b"
    },
    {
      "id": "evt_002",
      "sequence": 2,
      "type": "message.exchanged",
      "actorAvatarId": "cat_b",
      "payload": {
        "text": "こんな制作手法を試してみたんだ"
      }
    },
    {
      "id": "evt_003",
      "sequence": 3,
      "type": "discovery.found",
      "actorAvatarId": "cat_a",
      "payload": { "discoveryId": "disc_001" }
    }
  ],
  "discoveries": [
    {
      "id": "disc_001",
      "title": "衣装のシルエット設計",
      "summary": "服飾の考え方を3D衣装へ応用できるかもしれない",
      "whyRelevant": "3Dアバター制作に関心があるため",
      "sourceAvatarId": "cat_b",
      "evidenceEventIds": ["evt_002"],
      "verification": "unverified"
    }
  ]
}
```

**利用法**：Task Force Aはこれをモックデータとして描画。Task Force Bは同じ形を出力・検証。最初からDB・LLM・3Dレンダラーを同時に動かす必要がない。

**重要な不整合（次の会議で扱う）**：この前回案の`EncounterScene.discoveries[]`には、元の`Discovery`型に存在する`encounterId`、`forAvatarId`、`createdAt`が含まれていない。意図的な表示用DTOの縮約なのか、単なる抜けなのか、**現時点で未決定**。DTOと永続化モデルを明確に分けるか、フィールドをそろえる必要がある。

---

## 6. このままコード化する前に解決したい契約上の問題

前回案は合理的な骨組みだが、**型定義をコピーしただけで着手すると統合時に問題が出る点**がある。Cの会議で判断したい。

### 6-1. 内部モデルと公開ビューを分ける

**問題**：`AvatarProfile` に`ownerId`が存在し、Aへ渡すと情報が漏れる可能性がある。

**提案**
```ts
type InternalAvatar = AvatarProfile; // サーバー内部のみ
type PublicAvatar = Pick<
  AvatarProfile,
  "avatarId" | "displayName" | "avatarPreset" | "publicBio" | "revision"
>;
```
- `PublicAvatar`はサーバー側で許可チェック・フィールド投影後に作成。
- `publicBio`は**本人が公開を選んだ内容のみ**。チャット履歴から勝手に生成して共有しない。
- 本人向け編集レスポンスと他者向け表示レスポンスも必要なら分ける。

### 6-2. 表示するシーンの閲覧主体を考える

**問題**：AのAlternekoから見るシーンと、BのAlternekoから見るシーンでは、持ち帰る発見や表示してよい情報が異なる。

**提案**
- `EncounterScene`を**viewer（誰が見ているか）ごとにサーバーで構成する**。
- フロントでは`forAvatarId`に依存せず、サーバーが作った本人向け`discoveries`だけを受け取る。
- 相手の非公開メモや内部`ownerId`を一切含めない。
- `viewerAvatarId`を明示するかは会議で決める。

### 6-3. メッセージイベントの公開範囲

**問題**：AI間会話のすべてを無条件に他者側へ見せると、本人が共有を想定していない情報が混じる可能性がある。

**提案**
- `message.exchanged.payload.text` は、**公開済みの文面のみ**を含む。
- 内部会話ログ全文と、人間へ表示する要約・吹き出しを分離する。
- 初回は「共有可として構成された短い発話」だけ保存／表示する運用も候補。
- **会話ログを保管するなら保存期間・削除・閲覧権限を決める**。

### 6-4. イベントの種類とpayloadの整合性

**問題**：前回の`payload`は`text?`と`discoveryId?`の組み合わせ自由で、不正なイベントが通る。

**提案**：Zodの**discriminated union**で種別ごとの合法なpayloadを固定する。

```ts
import { z } from "zod";

const Base = z.object({
  id: z.string().min(1),
  encounterId: z.string().min(1),
  sequence: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
});

export const WorldEventSchema = z.discriminatedUnion("type", [
  Base.extend({
    type: z.literal("encounter.started"),
    actorAvatarId: z.string(),
    targetAvatarId: z.string(),
    payload: z.object({}),
  }),
  Base.extend({
    type: z.literal("message.exchanged"),
    actorAvatarId: z.string(),
    targetAvatarId: z.string(),
    payload: z.object({ text: z.string().min(1) }),
  }),
  Base.extend({
    type: z.literal("discovery.found"),
    actorAvatarId: z.string(),
    targetAvatarId: z.string().optional(),
    payload: z.object({ discoveryId: z.string() }),
  }),
  Base.extend({
    type: z.literal("encounter.ended"),
    actorAvatarId: z.string(),
    targetAvatarId: z.string().optional(),
    payload: z.object({}),
  }),
]);

export type WorldEvent = z.infer<typeof WorldEventSchema>;
```

※スニペットは**説明用**。`targetAvatarId`の必須性、時刻の形式、`sequence`が0開始か1開始か、イベントの欠損を許すかは未決定。

### 6-5. 出会いは成功だけではない

**問題**：相手不在や発見なしを表す型がないと、UIが結果を捏造したり「発見があったこと」にしてしまう。

**提案候補**：
- `Encounter.status = waiting | active | completed | failed | canceled`。
- `Discovery[]` が空でも正常終了可能。
- `EncounterScene`は `events: []` や `discoveries: []` を許容。
- 非同期の伝言板や「まだ相手がいない」状態は、今回のコードフリーズ範囲に含むか否かを別途決定。
- 会話不成立時も、UI側では正直に状態を表示する。

### 6-6. 発見の出所は「誰に聞いたか」と「正しいか」を分ける

**問題**：`sourceAvatarId`があっても、情報の真偽は保証されない。

**提案**
- `evidenceEventIds` で**実際の発言イベント**へリンクする。
- 外部資料のURLがあるなら別フィールドへ格納する。
- `verification`は`unverified | supported | disputed`を踏襲可能。ただし何をもって`supported`か基準を定める。
- 「その発見が本人にとって新しかったか」はサーバーだけでは通常確定できない。本人の反応と分けて扱う。

### 6-7. `avatarPreset`のマニフェストが必要

**問題**：`colorId = "blue"`などのIDだけでは、どのモデルのどのマテリアルに反映すべきか不明。

**提案**：`assets/avatars/manifest.json`で少なくとも以下を定義する。
- `baseModelId`と対応する`.vrm`アセットの識別子
- `variantId`／`colorId`／`accessoryIds`の許可候補
- その組み合わせが有効かどうか
- 表示側でどう適用するかのバージョン

**注意**：任意のヘア・衣装差し替えは単なるJSON編集では実現しない。事前制作したモデル差分・パーツ・マテリアル制御が必要。最初は**配色／表情／少数の準備済み差分**に限定してよい。

### 6-8. 楽観ロックと更新の意図

- `revision`が一致する場合のみ更新する、などの競合更新ルールを決める。
- `update_avatar`などの操作で、本人認可とプリセット値のバリデーションをサーバーで行う。
- **プレビューと確定を分ける**かはUX判断。最小実装では変更→反映でもよいが意図を明確にする。

### 6-9. イベントの整合性・配信方式

- `eventId`はサーバー生成。LLM生成文の一部にしない。
- `sequence`は同一Encounter内の単調増加とし、再送時の重複を検出。
- 「会話の1ターン＝1イベント」か「複数内部ターンを集約した要約イベント」かを決める。
- まずは**履歴取得・リプレイ**ができればよい。低遅延ストリーミングやWebSocketは**必要性が確認できた時に採用**。
- UIからのAPI操作が成功したかはサーバー応答で判断。ローカルで成功を捏造しない。

---

## 7. データの流れ：同じ出来事を3つの側面で扱う

```text
人間（普段のAIホスト）
    │ 「猫を送り出して」「姿を変えて」など
    ▼
Nyarcade MCP サーバー
    ├─ 認可・アバタープリセット更新 ──────────────┐
    └─ Encounter開始／AI間会話 ───────────────┐   │
                                             ▼   ▼
                                サーバー内の永続データ
                                Avatar / Encounter / Event / Discovery
                                             │
                                 権限チェック／公開用DTOへ投影
                                             ▼
                                   EncounterScene (C)
                                             │
                           ┌─────────────────┴────────────────┐
                           ▼                                  ▼
                 MCP App (A: Three.js)                ホストLLM向け結果
              表情・演出・発見の選択表示             発見を自然な文章で報告
                           │                                  │
                           └───────────────┬──────────────────┘
                                           ▼
                              人間が発見を受け取り、深掘り
```

**AI / Server / MCP App の役割**
- **AIが作る**：会話、質問、文脈間の橋渡し、発見候補、説明文。
- **サーバーが作る**：ID、認証、参加者、イベントの確定、時刻、順序、許可の判定、公開DTO、永続化。
- **MCP Appが作る**：描画、座標、カメラ、アニメーション、吹き出し、プレビュー、UI操作。

**LLMに生成させない方がよい値**：`ownerId`、`avatarId`、`encounterId`、`sequence`、`createdAt`、権限、WebGL上の生座標、アニメーション内部識別子など、整合性を必要とするもの。

**重要**：「AI間会話をホストLLMが実行しているのか、サーバー内LLMが実行しているのか」は実コードで確認すること。ホストのツール呼び出し回数や非同期性に影響するため、現時点では断定しない。

→ 2026-12-10 に、会話と発見はホストの LLM が進め、サーバーは会話用の LLM を動かさないと決めた ([ADR-009](decisions/009-host-llm-runs-conversation.md))。

---

## 8. 推奨されるMCPツール境界（提案）

| Tool / API の概念名 | 用途 | 入力例 | 出力例 |
| --- | --- | --- | --- |
| `get_avatar_options` | 変更可能な部位 | なし | 部位の説明・色形式・初期配色 |
| `get_avatar` | 自分のAlternekoの現在設定 | 本人の認証文脈 | 本人向けAvatar DTO |
| `preview_avatar` | 変更前の外見案のプレビュー | プリセット案 | 変更候補／プレビュー情報 |
| `update_avatar` | 本人の外見を確定変更 | `parts`＋`expectedRevision` | 更新結果＋新`revision` |
| `start_encounter` | 交流開始・参加 | 許可済み公開プロフィール等 | `encounterId`と状態 |
| `get_encounter` | 出会いの状態確認 | `encounterId` | 状態・参加者公開情報 |
| `get_encounter_scene` | 表示／リプレイ用データ取得 | `encounterId` | **閲覧者別 `EncounterScene`** |
| `get_discoveries` | 本人に届ける発見 | 本人の認証文脈 | `Discovery[]`相当 |

※これは**ツール名の提案**であって現行MCPのツール一覧ではない。既存の `show_avatar` や既存のAI会話ツールとの重複、ホストが期待するフローを確認してから採否を決定する。

**すぐに必要なものと将来機能を分ける**
- **P0**：本人のアバター取得／2体の表示／実交流のイベント＋発見を受け取る。
- **P1**：自然言語プリセット変更の永続化／履歴閲覧。
- **P2**：高度なプレビュー・アニメーション／非同期伝言板／動的UI。

---

## 9. DBの最小構成（前回案の継承）

### 9-1. 提案テーブル

| テーブル | 内容 | 最小限必要な関連 |
| --- | --- | --- |
| `avatars` | オーナー、表示名、プリセット、公開プロフィール、`revision` | `ownerId`→認証ユーザー |
| `encounters` | 開始・終了、参加者、状態 | A/Bの`avatarId`、状態 |
| `events` | 交流で起きた順序付きイベントと公開可の発話 | `encounterId`、`sequence` |
| `discoveries` | 発見候補と関係性・出所 | `encounterId`、`forAvatarId`、`sourceAvatarId`、証拠イベント |

最小4テーブルは**会話時の提案**。実際には`users`、`encounter_participants`、`discovery_evidence`、共有権限管理などが必要になる可能性がある。MVPでどう簡略化するかは会議で決定。

### 9-2. DBの方針

- データベースは**現行サーバー実装を尊重**。既存のDBを使っている場合、短期間でD1へ移行しない。
- Cloudflare Workers環境でDB未導入なら**D1**は候補。VRMアセットは当面静的配信でよく、**R2は必須ではない**。
- Durable Objects/WebSocketも**リアルタイム性が本当に必要な時だけ**。
- DBスキーマとMCP公開レスポンスは一致させる必要がない。公開前に**閲覧者に対する許可判定**を実施する。
- 保存期間・削除要求・共有取り消し・ログの取り扱いを最初に最低限定める。

### 9-3. 設計会議で特に確認すべき点

- 1ユーザー1Alternekoなのか？ 複数AIホストから同じAlternekoを扱えるのか？
- `ownerId`はホストごとの認証IDか、Nyarcade独自IDか？
- Encounterは1対1のみか、将来1対多を想定するか？ → 1対1。1回の交流で最大5人と順に話し、相手1人につき発見1件（[ADR-014](decisions/014-one-discovery-per-partner.md)）
- 会話イベントを逐次保存するか、終了後にまとめるか？
- 相手の発話をどこまで誰が見られるか？
- Discoveryの抽出・根拠・削除・修正をどう管理するか？
- デフォルトアバターとプリセット定義はDBか静的マニフェストか？
- 開発中の匿名化ログをどの範囲まで残すか？

---

## 10. 全員での設計会議：何をどの順に決めるか

**狙い：会議終了時にAとBが別ブランチで実装を開始できる状態。**

| 順 | 合意したい項目 | 会議終了時の成果 |
| --- | --- | --- |
| 1 | **現行リポジトリの事実確認** | 現在のフォルダ、MCPツール、DB、使用ライブラリ、動画のデモコード位置 |
| 2 | **責務と依存方向** | A／B／Cをどこに置くか、既存コードを壊さないか |
| 3 | **IDと公開範囲** | 内部・公開のモデル分割、認証コンテキスト |
| 4 | **AvatarPresetとアセット対応** | モデル、色、アクセサリの合法な選択肢とマニフェスト |
| 5 | **Encounter／WorldEvent** | `type`、`payload`、順序、終了・失敗 |
| 6 | **Discovery** | 出所、根拠、関連性、発見なし、検証状態 |
| 7 | **EncounterScene DTO** | Aが受け取る最終レスポンス、閲覧者別フィルタ |
| 8 | **フィクスチャと契約テスト** | A/B共通の正常系・空状態・不正データ |
| 9 | **DBとAPIの最小実装** | 誰が何を保存し、どこでDTOへ変換するか |
| 10 | **統合と撤退条件** | 毎日の合流テスト、間に合わない機能の切り方 |

### 参加者全員で決めるべき最小セット

**必須の合意事項**
- `contracts`パッケージ（もしくは共有ディレクトリ）の場所
- `AvatarProfile`（内部）と公開Avatar DTOの違い
- `avatarPreset`のID集合と静的マニフェスト
- `WorldEvent`のイベント種別・必須フィールド
- `Discovery`の必須フィールドと発見なし
- `EncounterScene`の**確定JSON 1本**
- 認証・権限境界
- フィクスチャ3つ以上＋テストの実行コマンド

**会議で決めなくても開発を始められるもの**
- 最終的な地形・カメラアングル・演出アニメーション
- 複雑な外見パーツの全組み合わせ
- 完全な関係グラフ・非同期伝言板
- 任意生成UI／Dynamicパターン
- VRoidMCPによる制作の自動化率

---

## 11. 統合に向けた契約テストとチェックリスト

### 11-1. 必須フィクスチャ

1. **`happy-path.json`**：アバター2体、開始→発話→発見→終了、発見に出所イベントが存在。
2. **`no-discovery.json`**：交流は終了するが、`discoveries: []`。UIは空状態を表示。
3. **`invalid-reference.json`**：存在しない`sourceAvatarId`／`discoveryId`／`evidenceEventIds`を含み、サーバーまたはテストで拒否。
4. 余裕があれば **`unauthorized-viewer.json`**：内部`ownerId`や非公開情報が公開レスポンスへ混入しないか検査。
5. 余裕があれば **`invalid-preset.json`**：許可されないアクセサリ／色組み合わせを拒否。

### 11-2. 型検証と参照整合性の違い

**Zod**で検証できるのは、主として各オブジェクトの構造・型・列挙値。

一方、
- イベントが示す`actorAvatarId`が本当に`avatars[]`に存在するか
- `discovery.found.payload.discoveryId`が`discoveries[]`にあるか
- `evidenceEventIds`が同一Encounter内にあるか
- `sequence`がユニーク／昇順か
- `schemaVersion`がサポート範囲か
- 閲覧者に許可されない発言が含まれないか

は、**相互参照検証・業務ルール・権限チェック**を別途用意する必要がある。`superRefine`等に入れられるものと、認証文脈に依存してサーバーでしか検証できないものを分ける。

### 11-3. 合流テストの順番

```text
Cで確定したfixture
   ├── AでMCP Appへ読み込む → 2体描画・イベント演出
   └── BでZod検証する     → DTOの形・参照整合性確認

Bの実データ → Cの検証 → Aのレンダラーへ差し替え
           → ホスト上で「交流→発見」全体を通す
```

**最低限の完了条件**：
- 違う外見の2体が、同じEncounterの参加者として表示される。
- 交流・発見が**実イベントに対応**する。
- 発見の出所へ最低1段階は辿れる。
- プリセットの変更が本人にのみ許可され、保存後に再取得できる（P1）。
- 発見なし／相手なしを捏造せず表示できる。
- AI間交流の失敗で、アバター描画や既存MCPが破壊されない。

---

## 12. 4日間ロードマップ（12/9〜12/12に示した前回案）

> ユーザーが12/9に「コードフリーズまで今日を含めて4日」と説明したことを前提にした日程。実際の締切時刻はチームで確認する。**12/11を機能統合の実質期限とし、12/12を安定化に使う**という提案。

| 日 | Task Force A | Task Force B | C／全員の合流点 |
| --- | --- | --- | --- |
| **12/9** | 動作済み3D基盤に2体＋モックイベントを載せる | 現行会話MCPを`WorldEvent`/`Discovery`に変換する方針を定める | `EncounterScene`、公開範囲、fixtureを固定 |
| **12/10** | プリセット変更・表示反映、MCP App操作導線 | 認可・avatar保存・event保存・Scene DTOの実装 | `contracts`のテストが両側で通る |
| **12/11** | 実APIへ差し替え、2体の会話・発見を表示 | 実会話からイベントと発見を返す | **縦に一本のE2Eを完成** |
| **12/12** | UI安定化・発表体験・fallback | ログ・エラー・セキュリティ・データ検査 | 実機デモ固定、回帰テスト |

**スコープ目安（前回提案）**
- **P0**：既存AIからMCP接続、異なる2体の表示、実際の交流の可視化と発見。
- **P1**：自然言語プリセット変更、履歴の永続化。
- **P2**：高度なアニメーション、自由探索、VRoidMCP制作過程のデモ、Dynamic UI。
- ただし、今回のホワイトボードでは**カスタマイズの奥深さ**が重視されている。P1がUX上どうしても重要なら、**モデルのバリエーション数を減らしてでもプリセット変更の縦の体験を優先**してよい。機能優先度は本会議で再確認する。

---

## 13. 決定履歴の書き方（議論をロストさせないため）

次のような短いADR（Architecture Decision Record）を残すとよい。

```md
# ADR-001: Avatar identity と描画アセットを分離

- 日付: 2026-12-09
- ステータス: Proposed / Accepted / Superseded
- 背景: Alternekoは外見が変化しても同一の存在であり続ける
- 選択肢:
  A. Avatar ID = VRMファイル
  B. 永続Avatar ID + Appearance/Preset ID（推奨案）
- 決定:
- 理由:
- 代償:
- 次に検証すること:
```

**最初にADR化する候補**
- Cの共有コードの置き方
- 公開／非公開アバターデータの境界
- `EncounterScene`のビューア別フィルタ
- イベントモデルと会話ログの関係
- DBの採用／非採用とデータ保持期間
- ユーザー向けプリセット編集と制作時VRoidMCPの分離

---

## 14. ソースと読み直すべき資料

### チーム資料・アップロード
- `P2HACKS2026 Day1 42e7e98a809f8029b4fbd01d1c430898.md`：12/5の発想。
- `P2HACKS2026_Day2.md`：12/6、愛着／発見の価値の切り分け。
- `P2HACKS2026_Day3.md`：12/7、MCP中心MVP、チーム分担、猫と世界観。
- `step-wb_whiteboard_transcript(2).md`：12/5〜7の板書（Claude転記＋解釈。写真との照合が必要な箇所あり）。
- `IMG_5399.jpeg`、`IMG_5401.jpeg`：12/8のフローと課題を撮影した板書。
- `image(5).webp`：12/9の「UXとしてのAlterneko」「心理的所有感／他者の存在性／デフォルト・共通素体・AIカスタマイズ」の板書。
- `画面録画 2026-12-07 105625.mp4`：MCP App内3Dアバター表示・移動の実証動画。
- `Nyarcade_context_handoff_2026-12-08.md`：12/8までの詳細な引き継ぎ。
- `NYARCADE_CONTEXT_FOR_CODEX.md`、`CODEX_MCP_CONVERSATION_REVIEW.md`、`NYARCADE_EVAL_RUBRIC.md`：AI会話MCPの観測・評価・プロンプト改善。

### Discordの関連投稿（閲覧にはサーバー権限が必要）
- 12/7、MVPを情報交換・発見に絞る：https://discord.com/channels/1444318218066857986/1566087740104122408/1579159505885860093
- 12/7、半同期的AI空間＋MCP：https://discord.com/channels/1444318218066857986/1566087740104122408/1579160257048084481
- 12/7、既存LLMチャットで体験を届ける：https://discord.com/channels/1444318218066857986/1566087740104122408/1579160500552597505
- 12/7、タスク担当：https://discord.com/channels/1444318218066857986/1566087740104122408/1579162206610661449
- 12/7、MCP設計・デモ動画：https://discord.com/channels/1444318218066857986/1444320260928049223/1579312095625748685
- チームのMCP設計文書：https://github.com/mofumofupop/step-chatlog_2026/blob/main/.draft/mcp.md

### 技術の一次リファレンス
- MCP仕様：https://modelcontextprotocol.io/
- MCP Apps公式：https://modelcontextprotocol.io/extensions/apps/overview
- MCP Apps SDK：https://github.com/modelcontextprotocol/ext-apps
- Three.js：https://threejs.org/
- VRoid：https://vroid.com/
- three-vrm：https://github.com/pixiv/three-vrm
- VRoid Studio向けMCPの候補：https://github.com/brainrom/vroid-studio-mcp
- VRoid Studio向けMCPの別候補：https://github.com/mcjo79/vroid-mcp
- Cloudflare Workers OAuth provider：https://github.com/cloudflare/workers-oauth-provider
- Generative UI / Dynamicパターン（Speaker Deck）：https://speakerdeck.com/yusukebe/aishi-dai-nouihadokohexing-ku-sono2
- P2HACKS2026の規定：https://github.com/p2hacks2026/regulation

### 体験リファレンス（どんな人間の欲求を満たすかで見る）
- Muse / Jolly：**魅力的なデフォルト＋任意のカスタマイズ**。
- キプフェル／まめふれんず：**完成された姿＋共通素体＋互換性のある個性化**。
- すれちがいMii広場：**偶然の出会いをあとから受け取る**。
- ねこあつめ：**見ていない時間の活動と痕跡**。
- Slowly：**非同期交流そのものに意味を持たせる**。
- Slack Catch up／GitHubタイムライン／GitGraph：**同じ出来事に対する異なる表現**。
- VRChat／cluster：**アバター・居場所・他者との距離**のリファレンス。今回のMCP Appをそれらへ移植する必要はない。

---

## 15. この資料を渡されたコーディングエージェント／参加者への依頼

**この文書だけで新規プロジェクトを生成せず、既存リポジトリの実体を先に調べること。**

1. 現行の`show_avatar`、MCPサーバー、会話・認証・DB実装の存在場所を特定。
2. 本書の**合意方針**と**GPT提案**を区別。勝手に未決の型・DB・技術を確定しない。
3. 現行コードの依存を最小限に保ち、A/Bが**Cの共通契約**で疎結合になる構造を提案。
4. 最初に**実データでなくフィクスチャで、2体表示＋発見のE2E**を作れるようにする。
5. サーバー内部・公開DTO・表示DTOを区別。認証と公開許可をプロンプトだけに依存させない。
6. 不足した実装や未検証のホスト対応を、実装済みであるかのように記載しない。
7. **「交流の事実」と「演出」を分離**。架空の出会い・架空の出所を本番データとして提示しない。
8. 迷ったら、**初回から使える共通素体／プリセット／他者の存在／発見を持ち帰る**という体験を優先。
9. 大規模リファクタリングより、短いコードフリーズ期間内で動く**縦の一本**を優先。
10. 最終成果として、**決定事項・保留事項・担当・統合のテスト条件**をMarkdownで残すこと。

### 設計会議の最終チェック

- [ ] **現行リポジトリのディレクトリと技術を把握した**
- [ ] **A / B / Cの責任境界を合意した**
- [ ] **Cの正本ファイル位置と所有者を決めた**
- [ ] **内部Avatarと公開Avatarの違いを決めた**
- [ ] **プリセットとモデルアセットの対応を決めた**
- [ ] **WorldEventとDiscoveryの型を合意した**
- [ ] **EncounterSceneの有効なJSONサンプルが一つある**
- [ ] **発見なし・不在・認可失敗の扱いを決めた**
- [ ] **Aでモック再生、Bで契約検証が動いた**
- [ ] **誰がいつE2E統合するか決めた**

**最も大切な問い**：

> 「Cのスキーマを決めたことで、AはAI会話の完成を待たずに作れ、Bは3D表示の完成を待たずに作れ、最終的に**同一の出会いを共有された事実として、いつものAIとMCP Appの両方から体験できるか？**」
