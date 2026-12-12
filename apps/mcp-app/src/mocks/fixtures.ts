import single from "@alterneko/contracts/fixtures/discovery-collection-single.json";
import two from "@alterneko/contracts/fixtures/discovery-collection.json";
import five from "@alterneko/contracts/fixtures/discovery-collection-five.json";
import board from "@alterneko/contracts/fixtures/discovery-collection-board.json";
import { paletteId } from "@alterneko/contracts";
import { manifest } from "../avatar/appearance.ts";
import type { ChatBridge } from "../tools/continue-in-chat.ts";

/**
 * ホストの外で開いたときだけ使う、contracts の fixture。
 * `?fixture=single|two|five|board|invalid|unknown-preset|avatar-preview` で切り替える。省くと single。
 * ホストの中ではここを読まない。
 */
export const fixtureFor = (name: string | null): unknown => {
  switch (name) {
    case "two":
      return two;
    case "five":
      return five;
    case "board":
      return board;
    // TODO(#117): contracts の fixture が入ったら、それを読む
    case "avatar-preview":
      return {
        kind: "avatar-preview",
        appearancePresetId: paletteId({
          ...manifest.defaults,
          hair: "#FFB7C5",
          hoodie: "#FFF4E0",
        }),
      };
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
