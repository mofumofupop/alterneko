import type { AvatarParts } from "@alterneko/contracts";
import type { ChatBridge, ContinueResult } from "../tools/continue-in-chat.ts";

/**
 * チャットに送る文。ご主人の発言として送るので、色の値は入れない定型文にする (ADR-035 と同じ)。
 * どの色かは updateModelContext で渡す。
 */
export const APPLY_MESSAGE = "この色にして";

/**
 * ホストの LLM に渡す文。プレビューを何度か出したあとでも、押した画面の配色を保存させるために渡す。
 * 色は server が #RRGGBB だと確かめた値で、ほかのユーザーの文は入らない。
 */
export const buildPaletteContext = (parts: AvatarParts) =>
  [
    "ご主人が Alterneko の App で猫の配色のプレビューを見て、この配色に決めた。まだ保存していない。",
    "get_my_avatar (appearanceOnly=true) で最新の revision を読み、下の JSON の 5 色を update_avatar の parts に、revision を expectedRevision に渡して保存する。保存したら、ご主人に短く伝える。出かける手順は始めない。",
    "",
    JSON.stringify(parts, null, 2),
  ].join("\n");

/**
 * 配色をホストの LLM に渡してから、チャットに定型文を送る (#119)。
 * updateModelContext を先に済ませないと、送った文に対する返事に配色が入らない。
 * App はツールを呼ばない (ADR-008)。update_avatar を呼ぶのはホストの LLM。
 */
export const applyPalette = async (
  bridge: Pick<ChatBridge, "updateModelContext" | "sendMessage">,
  parts: AvatarParts,
): Promise<ContinueResult> => {
  try {
    await bridge.updateModelContext({
      content: [{ type: "text", text: buildPaletteContext(parts) }],
    });
    const result = await bridge.sendMessage({
      role: "user",
      content: [{ type: "text", text: APPLY_MESSAGE }],
    });
    if (result.isError) {
      return { ok: false, reason: "チャットに送れませんでした" };
    }
    return { ok: true };
  } catch (error) {
    console.warn("配色をチャットに送れませんでした", error);
    return { ok: false, reason: "チャットに送れませんでした" };
  }
};
