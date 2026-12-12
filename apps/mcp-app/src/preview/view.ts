import type { ContinueResult } from "../tools/continue-in-chat.ts";

/** 「この色にする」を押したときの処理。ホストが対応していなければ渡さず、ボタンを出さない */
export type ApplyHandler = () => Promise<ContinueResult>;

/** 送り終えたあとに出す一言。保存するのはホストの LLM なので、チャットを見てもらう */
export const APPLIED_TEXT = "チャットで保存をお願いしました";

/**
 * 配色のプレビューの、舞台の下に出すもの (#119)。「この色にする」ボタンだけを置く。
 * 一度送れたら、同じプレビューからは押せないままにする。送れなかったら、理由を出して押し直せるようにする。
 */
export const renderPreviewActions = (
  container: HTMLElement,
  onApply: ApplyHandler | undefined,
) => {
  if (!onApply) {
    container.replaceChildren();
    container.hidden = true;
    return;
  }
  const button = document.createElement("button");
  button.type = "button";
  button.className = "button button-primary";
  button.textContent = "この色にする";
  const status = document.createElement("p");
  status.className = "continue-status";
  status.setAttribute("aria-live", "polite");

  button.addEventListener("click", async () => {
    button.disabled = true;
    status.textContent = "";
    const result = await onApply();
    // 送れたら押せないままにする。同じ配色を二度保存させない
    button.disabled = result.ok;
    status.textContent = result.ok ? APPLIED_TEXT : result.reason;
  });

  container.replaceChildren(button, status);
  container.hidden = false;
};
