import { EncounterIdSchema, EventIdSchema } from "@alterneko/contracts";
import { describe, expect, it } from "vitest";
import { MESSAGE_LIMIT } from "../src/conversation/limits.ts";
import { MOVES } from "../src/conversation/moves.ts";
import {
  type ConversationEvent,
  moveForSequence,
  nextTurn,
  partnerMessages,
  speakerSeat,
} from "../src/encounters/turns.ts";

const encounterId = EncounterIdSchema.parse("enc_turns");

const eventsUpTo = (count: number): ConversationEvent[] =>
  Array.from({ length: count }, (_, index) => ({
    eventId: EventIdSchema.parse(`evt_${index + 1}`),
    sequence: index + 1,
    seat: speakerSeat(index + 1),
    text: `発言 ${index + 1}`,
  }));

describe("speakerSeat", () => {
  // 先に待っていた seat 0 は、もう立ち去っていることがある。いま組んだ seat 1 から話す (#50)。
  it("あとから入った seat 1 が奇数番目、seat 0 が偶数番目を送る", () => {
    expect([1, 2, 3, 4, 5, 6, 7].map(speakerSeat)).toEqual([
      1, 0, 1, 0, 1, 0, 1,
    ]);
  });
});

describe("moveForSequence", () => {
  it("1 通目と最後の 1 通には操作を付けない", () => {
    expect(moveForSequence(encounterId, 1)).toBeUndefined();
    expect(moveForSequence(encounterId, MESSAGE_LIMIT)).toBeUndefined();
  });

  it("あいだの発言に、5 つの操作を 1 回ずつ配る", () => {
    const moves = Array.from({ length: MESSAGE_LIMIT - 2 }, (_, index) =>
      moveForSequence(encounterId, index + 2),
    );
    expect([...moves].sort()).toEqual([...MOVES].sort());
  });

  it("同じ出会いと sequence なら何度呼んでも同じ操作になる", () => {
    expect(moveForSequence(encounterId, 3)).toBe(
      moveForSequence(encounterId, 3),
    );
  });

  it("出会いによって配る順番が変わる", () => {
    const orderOf = (id: string) =>
      Array.from({ length: MESSAGE_LIMIT - 2 }, (_, index) =>
        moveForSequence(EncounterIdSchema.parse(id), index + 2),
      ).join(",");
    const orders = new Set(
      Array.from({ length: 20 }, (_, index) => orderOf(`enc_${index}`)),
    );
    expect(orders.size).toBeGreaterThan(1);
  });
});

describe("nextTurn", () => {
  it("発言がなければ、seat 1 は 1 通目を送り、seat 0 は相手の番を待つ", () => {
    expect(nextTurn(encounterId, 1, [])).toEqual({ kind: "first" });
    expect(nextTurn(encounterId, 0, [])).toEqual({ kind: "partner" });
  });

  it("相手が送ったあとは、相手の最後の発言と操作を付けて返事を求める", () => {
    expect(nextTurn(encounterId, 0, eventsUpTo(1))).toEqual({
      kind: "reply",
      lastMessage: { eventId: "evt_1", text: "発言 1" },
      move: moveForSequence(encounterId, 2),
    });
  });

  it("自分が送ったあとは相手の番になる", () => {
    expect(nextTurn(encounterId, 1, eventsUpTo(1))).toEqual({
      kind: "partner",
    });
  });

  it("最後の 1 通は操作を付けずに last にする", () => {
    expect(nextTurn(encounterId, 1, eventsUpTo(MESSAGE_LIMIT - 1))).toEqual({
      kind: "last",
      lastMessage: {
        eventId: `evt_${MESSAGE_LIMIT - 1}`,
        text: `発言 ${MESSAGE_LIMIT - 1}`,
      },
    });
  });
});

describe("partnerMessages", () => {
  it("相手の発言だけを送った順に返す", () => {
    expect(partnerMessages(1, eventsUpTo(4))).toEqual([
      { eventId: "evt_2", text: "発言 2" },
      { eventId: "evt_4", text: "発言 4" },
    ]);
  });
});
