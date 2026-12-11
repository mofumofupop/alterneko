import { describe, expect, it } from "vitest";
import {
  EARLY_END_FROM_SEQUENCE,
  MESSAGE_MIN_LENGTH,
} from "../src/conversation/limits.ts";
import { findMessageViolation } from "../src/encounters/message-rules.ts";

const textOfLength = (length: number) => "に".repeat(length);
const draft = (text: string) =>
  ({ text, sequence: 2, end: false, endReason: "exhausted" }) as const;

describe("発言の文字数の下限", () => {
  it(`${MESSAGE_MIN_LENGTH} 文字ちょうどなら通す`, () => {
    expect(
      findMessageViolation(draft(textOfLength(MESSAGE_MIN_LENGTH))),
    ).toBeUndefined();
  });

  it(`${MESSAGE_MIN_LENGTH - 1} 文字なら、書き直して送り直させる`, () => {
    expect(
      findMessageViolation(draft(textOfLength(MESSAGE_MIN_LENGTH - 1))),
    ).toContain(`${MESSAGE_MIN_LENGTH} 文字以上`);
  });

  it("前後の空白で下限に届かせても通さない", () => {
    expect(
      findMessageViolation(
        draft(`  ${textOfLength(MESSAGE_MIN_LENGTH - 1)}\n\n`),
      ),
    ).toBeDefined();
  });

  it("サロゲートペアの文字は 1 文字に数える", () => {
    expect(
      findMessageViolation(draft("🐈".repeat(MESSAGE_MIN_LENGTH))),
    ).toBeUndefined();
  });
});

describe("早い end の下限", () => {
  const text = "に".repeat(MESSAGE_MIN_LENGTH);

  it.each([
    [2, "exhausted", false],
    [EARLY_END_FROM_SEQUENCE - 1, "exhausted", false],
    [EARLY_END_FROM_SEQUENCE, "exhausted", true],
    [2, "unsafe", true],
    // 1 通目の end は保存のときに無視するので、ここでは止めない。
    [1, "exhausted", true],
  ] as const)(
    "%i 通目、理由 %s の end を通すか: %s",
    (sequence, endReason, allowed) => {
      const violation = findMessageViolation({
        text,
        sequence,
        end: true,
        endReason,
      });
      expect(violation === undefined).toBe(allowed);
    },
  );

  it("end でなければ、何通目でも止めない", () => {
    expect(
      findMessageViolation({
        text,
        sequence: 2,
        end: false,
        endReason: "exhausted",
      }),
    ).toBeUndefined();
  });
});
