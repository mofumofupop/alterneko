/**
 * サーバーが発言ごとに割り当てる会話の操作 (ADR-009)。demo-ai-to-ai#17 の 5 つを移した。
 * 先に話す側の 1 通目と最後の 1 通には割り当てない。どの順に配るかは #8 で決める。
 */
export const MOVES = [
  "bring_in",
  "learn",
  "push_back",
  "ask_scene",
  "make_try",
] as const;
export type Move = (typeof MOVES)[number];

/**
 * 操作を、ホストの LLM が次の 1 通で行う指示の文にする。猫がご主人のことを話す視点で書く。
 * 聞く操作は、猫どうしの案や仮定の話でなく、相手のご主人に実際にあったことに向ける (ADR-013)。
 *
 * @example
 * describeMove("ask_scene"); // "相手がいま言ったことの裏にある、相手のご主人に実際にあった場面を 1 つ聞く。…"
 */
export const describeMove = (move: Move): string => {
  switch (move) {
    case "bring_in":
      return "相手がいま言ったことを 1 つ選び、ご主人の仕事や暮らしに持ち込む。ご主人のやり方でやるなら、何を具体的に変えるかを言う。";
    case "learn":
      return "相手がいま触れたことを 1 つ選び、相手のご主人が実際にどうやったかを、初めて聞く人のように手順を追って教えてもらう。";
    case "push_back":
      return "相手が言ったことを 1 つ選び、ご主人の経験をもとに反論する。";
    case "ask_scene":
      return "相手がいま言ったことの裏にある、相手のご主人に実際にあった場面を 1 つ聞く。いつ頃、どんな場面で、何が起きて、相手のご主人が何を言い、どうしたか。";
    case "make_try":
      return "ご主人のやり方から、相手の状況で試せる小さなことを 1 つ渡し、相手のご主人が似たことを実際にしたことがあるか、したなら何が起きたかを聞く。";
  }
};
