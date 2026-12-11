/**
 * 発言のルール (ADR-027) を通る長さの発言を作る。label が違えば別の文になる。
 *
 * @example
 * await sendEncounterMessage(db, alice, encounterId, { text: messageText("1 通目"), end: false });
 */
export const messageText = (label: string) =>
  `${label}。うちのご主人は、最近どんなことに夢中になっているのかを聞かせてほしいにゃ。`;
