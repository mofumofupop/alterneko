import { DiscoverySchema, toolContracts } from "@alterneko/contracts";

// 指示と結果の案内に書く数。ADR が変わったらここだけを直し、文面は変えずに済むようにする。

/** 会話は両方の発言を合わせてこの通数で終わる (ADR-009、demo-ai-to-ai#17) */
export const MESSAGE_LIMIT = 7;

/** 1 回の発言の文字数の上限 (ADR-007)。発言は contracts に入れないので、server の中に置く */
export const MESSAGE_MAX_LENGTH = 2000;

/** 1 回の submit_discoveries で送れる発見の候補の数。ADR-009 で仮に決めた値で、#26 で見直す */
export const DISCOVERY_CANDIDATE_LIMIT = 3;

/** ご主人に届ける発見の数は、話した相手の数まで。1 回の交流で話す相手は最大 5 人 (#26) */
export const PARTNER_LIMIT = 5;

/** get_encounter を呼び直すまでに待つ秒数 (ADR-008) */
export const POLL_INTERVAL_SECONDS = 10;

export const DISCOVERY_TITLE_MAX_LENGTH = DiscoverySchema.shape.title.maxLength;
export const DISCOVERY_SUMMARY_MAX_LENGTH =
  DiscoverySchema.shape.summary.maxLength;
export const RELEVANCE_MAX_LENGTH =
  toolContracts.show_discoveries.input.shape.items.element.shape.relevance
    .maxLength;
