import single from "@alterneko/contracts/fixtures/discovery-collection-single.json";
import two from "@alterneko/contracts/fixtures/discovery-collection.json";
import five from "@alterneko/contracts/fixtures/discovery-collection-five.json";
import board from "@alterneko/contracts/fixtures/discovery-collection-board.json";
import avatarPreview from "@alterneko/contracts/fixtures/avatar-preview.json";
import type { ChatBridge } from "../tools/continue-in-chat.ts";

/**
 * ホストの外で開いたときだけ使う、contracts の fixture。
 * `?fixture=single|two|three|four|five|board|board-only|invalid|unknown-preset|avatar-preview` で切り替える。省くと single。
 * three と four は、five の最初の 3 件と 4 件 (舞台に並ぶ猫の数を確かめるため)。
 * ホストの中ではここを読まない。
 */
export const fixtureFor = (name: string | null): unknown => {
  switch (name) {
    case "two":
      return two;
    case "three":
      return { ...five, discoveries: five.discoveries.slice(0, 3) };
    case "four":
      return { ...five, discoveries: five.discoveries.slice(0, 4) };
    case "five":
      return five;
    case "board":
      return board;
    // 出会った相手がいないお出かけ。ワールドには掲示板の書き手と見本の猫が立つ (#112)
    case "board-only":
      return {
        ...board,
        discoveries: board.discoveries.filter(
          ({ origin }) => origin !== "encounter",
        ),
      };
    case "avatar-preview":
      return avatarPreview;
    case "invalid":
      return { discoveries: "スキーマに合わない入力" };
    case "unknown-preset":
      return {
        ...single,
        discoveries: single.discoveries.map((discovery) => ({
          ...discovery,
          sourceAvatar: {
            ...discovery.sourceAvatar,
            appearancePresetId: "not-in-manifest",
          },
        })),
      };
    default:
      return single;
  }
};

/** ホストの外で「話し続ける」を試すための偽物。送る中身をコンソールに出すだけ */
export const consoleChatBridge: ChatBridge = {
  getHostCapabilities: () => ({
    updateModelContext: { text: {} },
    message: { text: {} },
  }),
  updateModelContext: async (params) => {
    console.info("updateModelContext", params);
    return {};
  },
  sendMessage: async (params) => {
    console.info("sendMessage", params);
    return {};
  },
};
