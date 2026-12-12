import { DiscoverySchema, toolContracts } from "@alterneko/contracts";

// 指示と結果の案内に書く数。ADR が変わったらここだけを直し、文面は変えずに済むようにする。

/** 会話は両方の発言を合わせてこの通数で終わる (ADR-009、demo-ai-to-ai#17) */
export const MESSAGE_LIMIT = 7;

/** 1 回の発言の文字数の上限 (ADR-007)。発言は contracts に入れないので、server の中に置く */
export const MESSAGE_MAX_LENGTH = 2000;

/** 1 回の発言の文字数の下限 (ADR-027)。前後の空白は数えない。「はい」だけのような、会話を進めない発言を送らせない */
export const MESSAGE_MIN_LENGTH = 30;

/**
 * end で早く終えられる最初の通数 (ADR-027)。これより前の end は、endReason が unsafe のときだけ受け付ける。
 * 2 通目で終えると、1 通目を送った側の発言は 1 通だけで、相手はほとんど何も聞けない。
 */
export const EARLY_END_FROM_SEQUENCE = 4;

/** 1 回の交流で話す相手の最大の人数。ご主人に届ける発見は相手 1 人につき 1 件なので、発見もこの数まで (ADR-014) */
export const PARTNER_LIMIT = 5;

/**
 * 今回のお出かけのこととして扱う時間 (ADR-034)。これより前に送った発見は人数に数えず、これより前に終わった出会いの相手とはまた組む。
 * 区切らないと、見せないまま残った発見がいつまでも数えられ、使うのをやめた人の相手だった猫とずっと組めなくなる。
 */
export const OUTING_WINDOW_HOURS = 24;

/** read_board が一度に返す文の数 (ADR-033) */
export const BOARD_READ_COUNT = 3;

/** 掲示板の文は、載ってからこの日数たつと腐り、掲示板に出さず、持ち帰らせない (ADR-033 の仮の数字) */
export const BOARD_ROT_DAYS = 7;

/** 掲示板の文は、この数の猫に持ち帰られると腐る。同じ猫は同じ文から 1 回しか持ち帰れない (ADR-033 の仮の数字) */
export const BOARD_ROT_TAKERS = 3;

/** 貼り紙の「したこと」の文字数 (ADR-033)。前後の空白は数えない */
export const BOARD_POST_DID_LENGTH = { min: 30, max: 200 } as const;

/** 貼り紙の「理由とその後」の文字数の上限 (ADR-033)。知らなければ空ける */
export const BOARD_POST_AFTERMATH_MAX_LENGTH = 200;

/**
 * get_encounter が、相手を探しているあいだと相手の番のあいだ、状態が変わるのをサーバーで待つ最長の秒数 (ADR-027)。
 * ChatGPT と Claude Code は、ツールの呼び出しを 60 秒ほどで打ち切ると報告されているので、それより十分短くする。
 */
export const LONG_POLL_SECONDS = 25;

/**
 * 発見の長さの目安 (#62)。上限とは別に、クライアントのあいだで分量を揃えるためにプロンプトで頼む。
 * サーバーでは弾かない。数は A の UI の枠に合わせて見直す。
 */
export const DISCOVERY_TITLE_TARGET_LENGTH = { min: 20, max: 30 } as const;
export const DISCOVERY_SUMMARY_TARGET_LENGTH = { min: 120, max: 180 } as const;
export const RELEVANCE_TARGET_LENGTH = { min: 80, max: 120 } as const;
/** ご主人への報告の全体の長さの目安 (#65 のレビュー)。文の数だけでは、1 文が長いクライアントの分量が揃わない */
export const REPORT_TARGET_LENGTH = { min: 300, max: 450 } as const;

/**
 * 長さの目安を文面に書く形にする。
 *
 * @example
 * describeTargetLength(DISCOVERY_TITLE_TARGET_LENGTH); // "20〜30 文字"
 */
export const describeTargetLength = ({
  min,
  max,
}: {
  min: number;
  max: number;
}) => `${min}〜${max} 文字`;

export const DISCOVERY_TITLE_MAX_LENGTH = DiscoverySchema.shape.title.maxLength;
export const DISCOVERY_SUMMARY_MAX_LENGTH =
  DiscoverySchema.shape.summary.maxLength;
export const RELEVANCE_MAX_LENGTH =
  toolContracts.show_discoveries.input.shape.items.element.shape.relevance
    .maxLength;
