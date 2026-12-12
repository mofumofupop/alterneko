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
  const continueGroup = onContinue ? createContinueGroup(onContinue) : null;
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
    if (continueGroup) article.append(continueGroup.control(discovery));
    return article;
  });
  container.replaceChildren(...items);
};

/**
 * 「話し続ける」のボタンと、押したあとの一言。
 * updateModelContext は前の文脈を上書きするので、1 件を送り終えるまで (sendMessage の完了まで)、
 * 一覧のすべてのボタンを押せなくする。押せると、先に押した発見の文に、あとから押した発見の文脈が付く。
 * 送れた発見のボタンは押せないままにする。
 */
const createContinueGroup = (onContinue: ContinueHandler) => {
  const buttons: HTMLButtonElement[] = [];
  const sent = new Set<HTMLButtonElement>();
  let busy = false;
  const setBusy = (value: boolean) => {
    busy = value;
    for (const button of buttons) button.disabled = value || sent.has(button);
  };

  const control = (discovery: CollectionDiscovery) => {
    const wrapper = element("div", "discovery-actions");
    const button = element("button", "continue-button", "話し続ける");
    button.type = "button";
    buttons.push(button);
    const status = element("p", "continue-status");
    status.setAttribute("aria-live", "polite");
    button.addEventListener("click", () => {
      if (busy) return;
      setBusy(true);
      status.textContent = "";
      void onContinue(discovery).then((result) => {
        if (result.ok) {
          sent.add(button);
          status.textContent = "チャットで続きを話そう";
        } else {
          status.textContent = result.reason;
        }
        setBusy(false);
      });
    });
    wrapper.append(button, status);
    return wrapper;
  };
  return { control };
};

export const renderError = (container: HTMLElement, reason: string) => {
  container.replaceChildren(element("p", "error", reason));
};
