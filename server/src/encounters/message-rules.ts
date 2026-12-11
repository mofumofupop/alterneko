import { MESSAGE_MIN_LENGTH } from "../conversation/limits.ts";

/** 発言を保存する前に確かめるのに使うもの */
export type MessageDraft = {
  text: string;
};

/**
 * 指示の文だけでは守らせられない発言のルールを、保存する前にサーバーで確かめる (ADR-024)。
 * 破っていれば、書き直し方を書いた invalid_input の message を返す。守っていれば undefined を返す。
 *
 * @example
 * const violation = findMessageViolation({ text });
 * if (violation !== undefined) return failWith({ code: "invalid_input", message: violation });
 */
export const findMessageViolation = ({
  text,
}: MessageDraft): string | undefined => {
  if ([...text.trim()].length < MESSAGE_MIN_LENGTH) {
    return `発言が短すぎる。${MESSAGE_MIN_LENGTH} 文字以上にして、相手の質問に答えるか、ご主人のことを話す。書き直して send_encounter_message で送り直す。`;
  }
  return undefined;
};
