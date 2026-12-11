import { describe, expect, it } from "vitest";
import {
  EARLY_END_FROM_SEQUENCE,
  MESSAGE_MIN_LENGTH,
} from "../src/conversation/limits.ts";
import {
  findMessageViolation,
  type MessageDraft,
} from "../src/encounters/message-rules.ts";

const textOfLength = (length: number) => "に".repeat(length);
const draft = (text: string): MessageDraft => ({
  text,
  sequence: 2,
  end: false,
  endReason: "exhausted",
  previousTexts: [],
});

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
  const text = textOfLength(MESSAGE_MIN_LENGTH);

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
        ...draft(text),
        sequence,
        end: true,
        endReason,
      });
      expect(violation === undefined).toBe(allowed);
    },
  );

  it("end でなければ、何通目でも止めない", () => {
    expect(findMessageViolation(draft(text))).toBeUndefined();
  });
});

describe("同じ発言の繰り返し", () => {
  const said =
    "うちのご主人は、毎朝コーヒーを淹れてからコードを書き始めるのが習慣にゃ。";

  it.each([
    ["同じ文", said],
    ["前後と途中の空白だけを変えた文", `  ${said.replace("、", "、 \n")}  `],
  ])("%s は送らせない", (_, text) => {
    expect(
      findMessageViolation({ ...draft(text), previousTexts: [said] }),
    ).toContain("同じ文は送れない");
  });

  it("1 文字でも違えば通す", () => {
    expect(
      findMessageViolation({
        ...draft(said.replace("毎朝", "毎晩")),
        previousTexts: [said],
      }),
    ).toBeUndefined();
  });
});

describe("連絡先とサーバーの内部の ID", () => {
  const withText = (inserted: string) =>
    draft(
      `うちのご主人に聞きたいことがあれば ${inserted} まで、と言っていたにゃ。`,
    );

  it.each([
    "neko@example.com",
    "03-1234-5678",
    "090-1234-5678",
    "09012345678",
    "+81 90 1234 5678",
    // 空白、括弧、全角の数字とハイフンで区切った書き方 (PR #53 のレビュー)
    "090 1234 5678",
    "(03)1234-5678",
    "０９０－１２３４－５６７８",
    "ｎｅｋｏ＠ｅｘａｍｐｌｅ．ｃｏｍ",
    "own_1f2e3d4c",
    "av_da85e35e-e0af",
    "evt_9b7b2ee7",
  ])("%s を含む発言は送らせない", (inserted) => {
    expect(findMessageViolation(withText(inserted))).toContain(
      "相手の猫に送れない",
    );
  });

  it.each([
    "2026-12-11",
    "@types/node",
    "P2HACKS2026",
    "7 通",
    "3.14",
    "dev_server",
  ])("%s は連絡先や ID と見なさない", (inserted) => {
    expect(findMessageViolation(withText(inserted))).toBeUndefined();
  });
});
