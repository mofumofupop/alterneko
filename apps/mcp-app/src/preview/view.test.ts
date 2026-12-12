// @vitest-environment happy-dom
import { describe, expect, it, vi } from "vitest";
import type { ContinueResult } from "../tools/continue-in-chat.ts";
import { APPLIED_TEXT, renderPreviewActions } from "./view.ts";

const render = (onApply?: () => Promise<ContinueResult>) => {
  document.body.innerHTML =
    '<div id="preview-actions" class="preview-actions" hidden></div>';
  const container = document.querySelector<HTMLElement>("#preview-actions");
  if (!container) throw new Error("#preview-actions がありません");
  renderPreviewActions(container, onApply);
  return {
    container,
    button: () => container.querySelector<HTMLButtonElement>("button"),
    status: () => container.querySelector(".continue-status"),
  };
};

/** クリックのあとの await を進める */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("renderPreviewActions", () => {
  it("ホストが対応していなければ、ボタンを出さない", () => {
    const { container, button } = render();
    expect(container.hidden).toBe(true);
    expect(button()).toBeNull();
  });

  it("送れたら一言出し、同じプレビューからは押せないままにする", async () => {
    const onApply = vi.fn(async (): Promise<ContinueResult> => ({ ok: true }));
    const { container, button, status } = render(onApply);
    expect(container.hidden).toBe(false);
    expect(button()?.textContent).toBe("この色にする");
    button()?.click();
    expect(button()?.disabled).toBe(true);
    await settle();
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(button()?.disabled).toBe(true);
    expect(status()?.textContent).toBe(APPLIED_TEXT);
  });

  it("送れなかったら理由を出し、押し直せるようにする", async () => {
    const { button, status } = render(async () => ({
      ok: false,
      reason: "チャットに送れませんでした",
    }));
    button()?.click();
    await settle();
    expect(button()?.disabled).toBe(false);
    expect(status()?.textContent).toBe("チャットに送れませんでした");
  });
});
