import type { DiscoveryCollection } from "@alterneko/contracts";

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
    return article;
  });
  container.replaceChildren(...items);
};

export const renderError = (container: HTMLElement, reason: string) => {
  container.replaceChildren(element("p", "error", reason));
};
