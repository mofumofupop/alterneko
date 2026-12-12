import type { DiscoveryCollection } from "@alterneko/contracts";
import type { ContinueResult } from "../tools/continue-in-chat.ts";

type CollectionDiscovery = DiscoveryCollection["discoveries"][number];

/** 「話し続ける」を押したときの処理。ホストが対応していなければ渡さず、ボタンを出さない */
export type ContinueHandler = (
  discovery: CollectionDiscovery,
) => Promise<ContinueResult>;

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
) => {
  const node = document.createElement(tag);
  node.className = className;
  // 発見の文章はホストの LLM や相手の発言に由来するので、HTML として解釈させない
  if (text !== undefined) node.textContent = text;
  return node;
};

/** 3D の読み込みを待たずに出す、最初の一言 */
export const renderGreeting = (container: HTMLElement, count: number) => {
  container.replaceChildren(
    element(
      "p",
      "greeting",
      `ただいま！${count} 人と出会って、${count} つ持ち帰ったよ`,
    ),
  );
};

/**
 * 発見の文章。3D が失敗しても、ここは必ず読めるようにする。
 * 交流に由来する内容 (`content`) と、ご主人にとっての意味 (`relevance`) を段を分けて出す。
 */
export const renderDiscoveries = (
  container: HTMLElement,
  collection: DiscoveryCollection,
  labelFor: (presetId: string) => string,
  onContinue?: ContinueHandler,
) => {
  const items = collection.discoveries.map((discovery) => {
    const article = element("article", "discovery");
    article.append(
      element("h2", "discovery-title", discovery.content.title),
      element(
        "h3",
        "discovery-heading",
        `${labelFor(discovery.sourceAvatar.appearancePresetId)}の子のお話から`,
      ),
      element("p", "discovery-body", discovery.content.summary),
      element("h3", "discovery-heading", "あなたにとって"),
      element("p", "discovery-body", discovery.relevance.summary),
    );
    if (onContinue) article.append(continueControl(discovery, onContinue));
    return article;
  });
  container.replaceChildren(...items);
};

/** 「話し続ける」のボタンと、押したあとの一言 */
const continueControl = (
  discovery: CollectionDiscovery,
  onContinue: ContinueHandler,
) => {
  const wrapper = element("div", "discovery-actions");
  const button = element("button", "continue-button", "話し続ける");
  button.type = "button";
  const status = element("p", "continue-status");
  status.setAttribute("aria-live", "polite");
  button.addEventListener("click", () => {
    button.disabled = true;
    status.textContent = "";
    void onContinue(discovery).then((result) => {
      if (result.ok) {
        status.textContent = "チャットで続きを話そう";
        return;
      }
      status.textContent = result.reason;
      button.disabled = false;
    });
  });
  wrapper.append(button, status);
  return wrapper;
};

export const renderError = (container: HTMLElement, reason: string) => {
  container.replaceChildren(element("p", "error", reason));
};
