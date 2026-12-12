import type { DiscoveryCollection } from "@alterneko/contracts";
import type { ContinueResult } from "../tools/continue-in-chat.ts";
import { createReadState } from "./read-state.ts";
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

export type ScreenElements = {
  /** 3D の舞台と発見の行を持つ一覧の画面 */
  list: HTMLElement;
  /** 一覧の画面の中の、発見の行を並べる場所 */
  rows: HTMLElement;
  detail: HTMLElement;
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
 * 発見の一覧と詳細の 2 つの画面 (#99)。開くと一覧から始め、行を押すと詳細を出す。
 * 詳細を開いた発見は既読になって押せなくなり、「他の発見を見る」は未読が残っているときだけ出す。
 * すべて読んだあとは、詳細から一覧に戻る手段を置かない (Figma の UI 決定版の ②)。
 */
export const renderDiscoveryScreens = (
  elements: ScreenElements,
  collection: DiscoveryCollection,
  options: { onContinue?: ContinueHandler; portraitOf?: PortraitSource } = {},
) => {
  const { onContinue, portraitOf } = options;
  const { discoveries } = collection;
  const read = createReadState(discoveries.map(({ id }) => id));
  // 送り終えた発見は、詳細を開き直しても「話し続ける」を押せないままにする
  const sent = new Set<string>();
  let sending = false;
  // いま出している詳細の「話し続ける」。送っているあいだに別の詳細へ移っても、送り終えたら状態を決め直す
  let shownContinue: {
    discovery: CollectionDiscovery;
    button: HTMLButtonElement;
    status: HTMLElement;
  } | null = null;

  const showList = (focusUnread = false) => {
    shownContinue = null;
    const rows = discoveries.map((discovery) => {
      const isRead = read.isRead(discovery.id);
      const item = element("li", "row-item");
      const row = element("button", isRead ? "row is-read" : "row");
      row.type = "button";
      row.dataset.discoveryId = discovery.id;
      const text = element("span", "row-text");
      const source = describeSource(discovery);
      const name = element("span", "row-name", source.name);
      if (source.origin !== null) {
        name.append(element("span", "row-origin", source.origin));
      }
      text.append(
        name,
        quotedText("span", "row-title", discovery.content.title),
      );
      row.append(
        partnerIcon("row-icon", portraitOf?.(discovery) ?? null),
        text,
      );
      if (isRead) {
        // 既読の行は押せない (Discord の #step-wb のワイヤーフレーム、12/11)。
        // 既読は背景と文字の色だけで分かるので、読み上げにも出す
        row.disabled = true;
        row.append(element("span", "visually-hidden", "既読"));
      } else {
        row.addEventListener("click", () => showDetail(discovery));
      }
      item.append(row);
      return item;
    });
    elements.rows.replaceChildren(...rows);
    elements.detail.hidden = true;
    elements.detail.replaceChildren();
    elements.list.hidden = false;
    // 開いていた行は既読で押せなくなっているので、次に読める行にフォーカスを移す
    if (focusUnread) {
      elements.rows.querySelector<HTMLElement>(".row:not(:disabled)")?.focus();
    }
  };

  const showDetail = (discovery: CollectionDiscovery) => {
    read.markRead(discovery.id);
    shownContinue = null;
    const sender = element("p", "detail-sender");
    sender.append(
      partnerIcon("detail-icon", portraitOf?.(discovery) ?? null),
      element("span", "", describeSource(discovery).sender),
    );
    const title = element("h2", "detail-title", discovery.content.title);
    // 画面が切り替わったことを、キーボードと読み上げに伝える
    title.tabIndex = -1;

    const actions = element("div", "detail-actions");
    const status = element("p", "continue-status");
    status.setAttribute("aria-live", "polite");
    if (read.hasUnread()) {
      const back = element(
        "button",
        "button button-secondary",
        "他の発見を見る",
      );
      back.type = "button";
      back.addEventListener("click", () => showList(true));
      actions.append(back);
    }
    if (onContinue) {
      const button = element("button", "button button-primary", "話し続ける");
      button.type = "button";
      button.disabled = sending || sent.has(discovery.id);
      if (sent.has(discovery.id)) status.textContent = "チャットで続きを話そう";
      button.addEventListener("click", () => {
        if (sending) return;
        sending = true;
        button.disabled = true;
        status.textContent = "";
        void onContinue(discovery).then((result) => {
          sending = false;
          if (result.ok) sent.add(discovery.id);
          if (!shownContinue) return;
          shownContinue.button.disabled = sent.has(shownContinue.discovery.id);
          // 結果の一言は、押した発見の詳細をまだ出しているときだけ書く
          if (shownContinue.discovery !== discovery) return;
          shownContinue.status.textContent = result.ok
            ? "チャットで続きを話そう"
            : result.reason;
        });
      });
      actions.append(button);
      shownContinue = { discovery, button, status };
    }

    const label = element("p", "label-pill");
    label.append(element("span", "", "なぜあなたに関係するの？"));
    elements.detail.replaceChildren(
      sender,
      title,
      quotedText("p", "detail-body", discovery.content.summary),
      label,
      quotedText("p", "detail-body", discovery.relevance.summary),
      ...(actions.childElementCount > 0 ? [actions] : []),
      status,
    );
    elements.list.hidden = true;
    elements.detail.hidden = false;
    title.focus();
  };

  showList();
};

export const renderError = (elements: ScreenElements, reason: string) => {
  elements.detail.hidden = true;
  elements.detail.replaceChildren();
  elements.list.hidden = false;
  elements.rows.replaceChildren(element("li", "error", reason));
};
