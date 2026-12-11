import type { EncounterId, EventId } from "@alterneko/contracts";
import type { QuotedMessage, Turn } from "../conversation/guidance.ts";
import { MESSAGE_LIMIT } from "../conversation/limits.ts";
import { type Move, MOVES } from "../conversation/moves.ts";

/** 保存した発言のうち、手番と案内を決めるのに使うもの */
export type ConversationEvent = {
  eventId: EventId;
  sequence: number;
  seat: number;
  text: string;
};

// 32 ビットの FNV-1a。出会いごとに操作の順番を変えるためだけに使い、偏りや衝突は気にしない。
const hash = (text: string) =>
  [...text].reduce(
    (value, char) => Math.imul(value ^ char.codePointAt(0)!, 16777619) >>> 0,
    2166136261,
  );

/**
/**
 * 新しい出会いで 1 通目を送る席。あとから入った seat 1 にする (ADR-027)。
 * 先に待っていた seat 0 は組まれるまでに立ち去っていることがあるが、seat 1 は start_encounter を呼んだばかりで、そこにいる。
 * 0008 より前に作った出会いは first_speaker_seat が 0 のままで、先に待っていた側から話す。
 */
export const FIRST_SPEAKER_SEAT = 1;

/**
 * sequence 番目の発言を送るのが seat 0 と seat 1 のどちらか。firstSpeakerSeat の席が 1 通目を送り、交互に話す。
 *
 * @example
 * speakerSeat(1, 1); // => 1
 * speakerSeat(2, 1); // => 0
 */
export const speakerSeat = (sequence: number, firstSpeakerSeat: number) =>
  (sequence - 1 + firstSpeakerSeat) % 2;

/**
 * sequence 番目の発言でする操作。1 通目と最後の 1 通には付けず、そのあいだの 5 通に 5 つの操作を 1 回ずつ配る (demo-ai-to-ai#17)。
 * 順番は出会いごとに変わり、同じ出会いと sequence なら何度呼んでも同じになる。
 *
 * @example
 * moveForSequence(encounterId, 2); // => "ask_scene" など
 */
export const moveForSequence = (
  encounterId: EncounterId,
  sequence: number,
): Move | undefined => {
  if (sequence <= 1 || sequence >= MESSAGE_LIMIT) {
    return undefined;
  }
  const order = [...MOVES].sort(
    (a, b) => hash(`${encounterId}:${a}`) - hash(`${encounterId}:${b}`),
  );
  return order[(sequence - 2) % order.length];
};

const toQuoted = (event: ConversationEvent): QuotedMessage => ({
  eventId: event.eventId,
  text: event.text,
});

/**
 * active の出会いで、閲覧者が次に何をするか。events は sequence の順に並べて渡す。
 *
 * @example
 * nextTurn(encounterId, 1, [], 1); // => { kind: "first" }
 */
export const nextTurn = (
  encounterId: EncounterId,
  viewerSeat: number,
  events: ConversationEvent[],
  firstSpeakerSeat: number,
): Turn => {
  const sequence = events.length + 1;
  if (speakerSeat(sequence, firstSpeakerSeat) !== viewerSeat) {
    return { kind: "partner" };
  }
  const lastEvent = events.at(-1);
  if (lastEvent === undefined) {
    return { kind: "first" };
  }
  const move = moveForSequence(encounterId, sequence);
  return move === undefined
    ? { kind: "last", lastMessage: toQuoted(lastEvent) }
    : { kind: "reply", lastMessage: toQuoted(lastEvent), move };
};

/**
 * 相手の発言だけを、送った順に引用の形で返す。会話が終わったあと、発見の根拠を選ぶのに使う (ADR-009)。
 *
 * @example
 * partnerMessages(0, events); // => [{ eventId, text }, …]
 */
export const partnerMessages = (
  viewerSeat: number,
  events: ConversationEvent[],
) => events.filter((event) => event.seat !== viewerSeat).map(toQuoted);
