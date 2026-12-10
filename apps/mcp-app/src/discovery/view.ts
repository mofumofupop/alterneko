import type { DiscoveryCollection } from "@alterneko/contracts";
import { cssColor, resolveAppearance } from "../avatar/appearance.ts";

export type ViewState =
  | { kind: "list" }
  | { kind: "detail"; index: number; relevanceShown: boolean };

type Item = DiscoveryCollection["discoveries"][number];

/**
 * 発見の文章。canvas には描かず、ふつうの HTML にする (長い日本語、コピー、読み上げ、3D が失敗したときのため)。
 * 文字列はすべて textContent で入れ、HTML として解釈しない。
 * 事実 (content) と、ホストの LLM の解釈 (relevance) は段を分ける。
 */
export class DiscoveryView {
  onChange: ((state: ViewState) => void) | undefined;
  private state: ViewState;
  private readonly items: Item[];

  constructor(
    private readonly root: HTMLElement,
    collection: DiscoveryCollection,
  ) {
    this.items = collection.discoveries;
    // 1 件のときは一覧を出さずに詳細へ進む (ADR-015)
    this.state =
      this.items.length === 1
        ? { kind: "detail", index: 0, relevanceShown: false }
        : { kind: "list" };
    document.addEventListener("keydown", (event) => this.onKey(event));
    this.render();
  }

  get current() {
    return this.state;
  }

  select(index: number) {
    if (!this.items[index]) return;
    this.setState({ kind: "detail", index, relevanceShown: false });
  }

  private setState(state: ViewState) {
    this.state = state;
    this.render();
    this.onChange?.(state);
  }

  private onKey(event: KeyboardEvent) {
    if (this.state.kind !== "detail") return;
    if (event.key === "Escape" && this.items.length > 1) {
      this.setState({ kind: "list" });
    } else if (event.key === "ArrowRight") {
      this.step(1);
    } else if (event.key === "ArrowLeft") {
      this.step(-1);
    }
  }

  private step(delta: number) {
    if (this.state.kind !== "detail" || this.items.length < 2) return;
    const count = this.items.length;
    this.select((this.state.index + delta + count) % count);
  }

  private render() {
    const count = this.items.length;
    const heading = el("p", "summary-line");
    heading.textContent = `${count}人と出会って、${count}つ持ち帰ったよ`;
    const body =
      this.state.kind === "list"
        ? this.renderList()
        : this.renderDetail(this.state.index, this.state.relevanceShown);
    this.root.replaceChildren(heading, body);
  }

  private renderList() {
    const list = el("ol", "cards");
    this.items.forEach((item, index) => {
      const appearance = resolveAppearance(
        item.sourceAvatar.appearancePresetId,
      );
      const button = el("button", "card");
      button.type = "button";
      button.addEventListener("click", () => this.select(index));
      button.append(
        badge(appearance.label, appearance.furColor),
        text("span", "card-title", item.content.title),
      );
      const entry = el("li");
      entry.append(button);
      list.append(entry);
    });
    return list;
  }

  private renderDetail(index: number, relevanceShown: boolean) {
    const item = this.items[index];
    const section = el("article", "detail");
    if (!item) return section;
    const appearance = resolveAppearance(item.sourceAvatar.appearancePresetId);

    const source = el("p", "source");
    source.append(
      badge(appearance.label, appearance.furColor),
      document.createTextNode("の子のお話から"),
    );
    section.append(
      source,
      text("h2", "title", item.content.title),
      text("p", "content", item.content.summary),
    );

    if (relevanceShown) {
      const relevance = el("section", "relevance");
      relevance.append(
        text("h3", "relevance-label", "あなたにとって"),
        text("p", "relevance-body", item.relevance.summary),
      );
      section.append(relevance);
    } else {
      const reveal = el("button", "reveal");
      reveal.type = "button";
      reveal.textContent = "あなたにとっては？";
      reveal.addEventListener("click", () =>
        this.setState({ kind: "detail", index, relevanceShown: true }),
      );
      section.append(reveal);
    }

    if (this.items.length > 1) {
      const nav = el("nav", "nav");
      nav.append(
        navButton("← 一覧", () => this.setState({ kind: "list" })),
        navButton("‹ 前", () => this.step(-1)),
        text("span", "position", `${index + 1} / ${this.items.length}`),
        navButton("次 ›", () => this.step(1)),
      );
      section.append(nav);
    }
    return section;
  }
}

const el = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  return element;
};

const text = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  content: string,
) => {
  const element = el(tag, className);
  element.textContent = content;
  return element;
};

const badge = (label: string, color: number | undefined) => {
  const element = el("span", "badge");
  const dot = el("span", "dot");
  dot.style.background = cssColor(color);
  element.append(dot, document.createTextNode(label));
  return element;
};

const navButton = (label: string, onClick: () => void) => {
  const button = el("button", "nav-button");
  button.type = "button";
  button.textContent = label;
  button.addEventListener("click", onClick);
  return button;
};
