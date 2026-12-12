import type { AvatarParts } from "@alterneko/contracts";
import { describe, expect, it, vi } from "vitest";
import {
  APPLY_MESSAGE,
  applyPalette,
  buildPaletteContext,
} from "./apply-palette.ts";

const parts: AvatarParts = {
  hair: "#FFB7C5",
  iris: "#3AA6A0",
  hoodie: "#FFF4E0",
  skirt: "#07333F",
  accent: "#01DFCA",
};

const bridge = (
  sendResult: { isError?: boolean } = {},
  order: string[] = [],
) => ({
  updateModelContext: vi.fn(async () => {
    order.push("context");
    return {};
  }),
  sendMessage: vi.fn(async () => {
    order.push("message");
    return sendResult;
  }),
});

describe("buildPaletteContext", () => {
  it("5 色を JSON で渡し、update_avatar で保存させ、出かけさせない", () => {
    const text = buildPaletteContext(parts);
    expect(text).toContain("update_avatar");
    expect(text).toContain("expectedRevision");
    expect(text).toContain("出かける手順は始めない");
    expect(JSON.parse(text.slice(text.indexOf("{")))).toEqual(parts);
  });
});

describe("applyPalette", () => {
  it("配色を渡してから、色を含まない定型文を送る", async () => {
    const order: string[] = [];
    const chat = bridge({}, order);
    await expect(applyPalette(chat, parts)).resolves.toEqual({ ok: true });
    expect(order).toEqual(["context", "message"]);
    expect(chat.sendMessage).toHaveBeenCalledWith({
      role: "user",
      content: [{ type: "text", text: APPLY_MESSAGE }],
    });
    expect(APPLY_MESSAGE).not.toMatch(/#[0-9A-F]{6}/i);
  });

  it("ホストが送るのを断ったら、理由を返す", async () => {
    await expect(
      applyPalette(bridge({ isError: true }), parts),
    ).resolves.toEqual({ ok: false, reason: "チャットに送れませんでした" });
  });

  it("途中で失敗したら、理由を返して文は送らない", async () => {
    const chat = bridge();
    chat.updateModelContext.mockRejectedValueOnce(new Error("closed"));
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(applyPalette(chat, parts)).resolves.toEqual({
      ok: false,
      reason: "チャットに送れませんでした",
    });
    expect(chat.sendMessage).not.toHaveBeenCalled();
  });
});
