import type { DiscoveryCollection } from "@alterneko/contracts";
import type { ContinueResult } from "../tools/continue-in-chat.ts";
import { describeSource } from "./source.ts";

type CollectionDiscovery = DiscoveryCollection["discoveries"][number];

/** 「話し続ける」を押したときの処理。ホストが対応していなければ渡さず、ボタンを出さない */
export type ContinueHandler = (
  discovery: CollectionDiscovery,
) => Promise<ContinueResult>;

/** 相手の猫のアイコンの画像の URL。描けない相手には null を返し、色の四角のままにする */
export type PortraitSource = (
  discovery: CollectionDiscovery,
) => Promise<string> | null;

/** カードを開いたときの処理。開き直すたびに呼ぶ。閉じたときは呼ばない */
export type OpenHandler = (discovery: CollectionDiscovery) => void;

/** 発見 1 件のカード。概要 (row) と詳細 (detail) のどちらか一方だけを出す */
type Card = {
  discovery: CollectionDiscovery;
  item: HTMLElement;
  row: HTMLButtonElement;
  detail: HTMLElement;
  title: HTMLElement;
  continueButton: HTMLButtonElement | null;
  status: HTMLElement;
};

const element = <K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
) => {
  const node = document.createElement(tag);
  node.className = className;
  // 発見の文章と表示名はホストの LLM や相手に由来するので、HTML として解釈させない
  if (text !== undefined) node.textContent = text;
  return node;
};

/** 相手の猫のアイコン。描き終わるまでと描けなかったときは、色の四角のままにする */
const partnerIcon = (className: string, portrait: Promise<string> | null) => {
  const icon = element("span", `partner-icon ${className}`);
  // 名前を隣に書いているので、アイコンは読み上げない
  icon.setAttribute("aria-hidden", "true");
  portrait?.then(
    (src) => {
      const image = element("img", "partner-portrait");
      image.alt = "";
      image.src = src;
      icon.append(image);
    },
    (error: unknown) => {
      console.warn("相手の猫のアイコンを描けませんでした", error);
    },
  );
  return icon;
};

/**
 * Figma の「「>」つきの文」。「>」は飾りなので読み上げない。
 * button の中には p を置けないので、行の中では span にする
 */
const quotedText = (tag: "p" | "span", className: string, text: string) => {
  const line = element(tag, `quoted ${className}`);
  const mark = element("span", "quoted-mark", ">");
  mark.setAttribute("aria-hidden", "true");
  line.append(mark, element("span", "quoted-text", text));
  return line;
};

/**
 * カードを見える位置まで App の中でスクロールする。
 * 舞台が上に固定されているぶんは、style.css の scroll-margin で空ける
 */
const scrollToCard = (item: HTMLElement) => {
  const margin = parseFloat(getComputedStyle(item).scrollMarginTop) || 0;
  // 見える範囲より高いカードは、nearest では途中が見えたまま動かないことがあるので、頭に合わせる
  const isTall = item.offsetHeight > window.innerHeight - margin;
  item.scrollIntoView({ block: isTall ? "start" : "nearest" });
};

/**
 * 発見のカードを並べる (#109)。最初はすべて概要で出し、押したカードをその場で詳細に変える。
 * 開けるのは同時に 1 枚だけで、別のカードを開くと、開いていたカードは概要に戻る。
 * 一度開いたカードは既読の色になるが、何度でも開ける。既読は描き直すと (新しい結果が届くと) 未読に戻る。
 */
export const renderDiscoveryCards = (
  rows: HTMLElement,
  collection: DiscoveryCollection,
  options: {
    onContinue?: ContinueHandler;
    portraitOf?: PortraitSource;
    onOpen?: OpenHandler;
  } = {},
) => {
  const { onContinue, portraitOf, onOpen } = options;
  // 送り終えた発見は、詳細を開き直しても「話し続ける」を押せないままにする
  const sent = new Set<string>();
  let sending = false;
  let openCard: Card | null = null;

  /** 「話し続ける」を押せるかを決め直す。送っているあいだは、どのカードでも押せない */
  const syncContinueButtons = () => {
    for (const { discovery, continueButton } of cards) {
      if (continueButton) {
        continueButton.disabled = sending || sent.has(discovery.id);
      }
    }
  };

  const setExpanded = (card: Card, expanded: boolean) => {
    card.row.hidden = expanded;
    card.row.setAttribute("aria-expanded", String(expanded));
    card.detail.hidden = !expanded;
    openCard = expanded ? card : null;
  };

  const open = (card: Card) => {
    if (openCard) setExpanded(openCard, false);
    if (!card.row.classList.contains("is-read")) {
      card.row.classList.add("is-read");
      // 既読は背景と文字の色だけで分かるので、読み上げにも出す
      card.row.append(element("span", "visually-hidden", "既読"));
    }
    // 前に送れなかったときの一言は、開き直したら消す
    card.status.textContent = sent.has(card.discovery.id)
      ? "チャットで続きを話そう"
      : "";
    setExpanded(card, true);
    onOpen?.(card.discovery);
    // 詳細に変わったことを、キーボードと読み上げに伝える
    card.title.focus({ preventScroll: true });
    scrollToCard(card.item);
  };

  const close = (card: Card) => {
    setExpanded(card, false);
    card.row.focus({ preventScroll: true });
    scrollToCard(card.item);
  };

  const continueWith = async (card: Card, handler: ContinueHandler) => {
    if (sending) return;
    sending = true;
    syncContinueButtons();
    card.status.textContent = "";
    const result = await handler(card.discovery);
    sending = false;
    if (result.ok) sent.add(card.discovery.id);
    syncContinueButtons();
    // 結果の一言は、押した発見の詳細をまだ出しているときだけ書く
    if (openCard !== card) return;
    card.status.textContent = result.ok
      ? "チャットで続きを話そう"
      : result.reason;
  };

  const createCard = (discovery: CollectionDiscovery, index: number): Card => {
    const source = describeSource(discovery);
    const portrait = portraitOf?.(discovery) ?? null;
    const detailId = `detail-${index}`;

    const row = element("button", "row");
    row.type = "button";
    row.setAttribute("aria-expanded", "false");
    row.setAttribute("aria-controls", detailId);
    const name = element("span", "row-name", source.name);
    if (source.origin !== null) {
      name.append(element("span", "row-origin", source.origin));
    }
    const text = element("span", "row-text");
    text.append(name, quotedText("span", "row-title", discovery.content.title));
    row.append(partnerIcon("row-icon", portrait), text);

    const sender = element("p", "detail-sender");
    sender.append(
      partnerIcon("detail-icon", portrait),
      element("span", "", source.sender),
    );
    const title = element("h2", "detail-title", discovery.content.title);
    title.tabIndex = -1;
    const label = element("p", "label-pill");
    label.append(element("span", "", "なぜあなたに関係するの？"));
    const actions = element("div", "detail-actions");
    const closeButton = element("button", "button button-secondary", "閉じる");
    closeButton.type = "button";
    actions.append(closeButton);
    const continueButton = onContinue
      ? element("button", "button button-primary", "話し続ける")
      : null;
    const status = element("p", "continue-status");
    status.setAttribute("aria-live", "polite");

    const detail = element("div", "detail");
    detail.id = detailId;
    detail.hidden = true;
    detail.append(
      sender,
      title,
      quotedText("p", "detail-body", discovery.content.summary),
      label,
      quotedText("p", "detail-body", discovery.relevance.summary),
      actions,
      status,
    );
    const item = element("li", "card");
    item.append(row, detail);

    const card: Card = {
      discovery,
      item,
      row,
      detail,
      title,
      continueButton,
      status,
    };
    row.addEventListener("click", () => open(card));
    closeButton.addEventListener("click", () => close(card));
    if (onContinue && continueButton) {
      continueButton.type = "button";
      continueButton.addEventListener("click", () => {
        void continueWith(card, onContinue);
      });
      actions.append(continueButton);
    }
    return card;
  };

  const cards = collection.discoveries.map(createCard);
  rows.replaceChildren(...cards.map(({ item }) => item));
};

export const renderError = (rows: HTMLElement, reason: string) => {
  rows.replaceChildren(element("li", "error", reason));
};
