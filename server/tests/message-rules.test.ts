import { describe, expect, it } from "vitest";
import { MESSAGE_MIN_LENGTH } from "../src/conversation/limits.ts";
import { findMessageViolation } from "../src/encounters/message-rules.ts";

const textOfLength = (length: number) => "に".repeat(length);

describe("発言の文字数の下限", () => {
  it(`${MESSAGE_MIN_LENGTH} 文字ちょうどなら通す`, () => {
    expect(
      findMessageViolation({ text: textOfLength(MESSAGE_MIN_LENGTH) }),
    ).toBeUndefined();
  });

  it(`${MESSAGE_MIN_LENGTH - 1} 文字なら、書き直して送り直させる`, () => {
    expect(
      findMessageViolation({ text: textOfLength(MESSAGE_MIN_LENGTH - 1) }),
    ).toContain(`${MESSAGE_MIN_LENGTH} 文字以上`);
  });

  it("前後の空白で下限に届かせても通さない", () => {
    expect(
      findMessageViolation({
        text: `  ${textOfLength(MESSAGE_MIN_LENGTH - 1)}\n\n`,
      }),
    ).toBeDefined();
  });

  it("サロゲートペアの文字は 1 文字に数える", () => {
    expect(
      findMessageViolation({ text: "🐈".repeat(MESSAGE_MIN_LENGTH) }),
    ).toBeUndefined();
  });
});
