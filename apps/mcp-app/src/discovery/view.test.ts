// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DiscoveryCollection } from "@alterneko/contracts";
import { fixtureFor } from "../mocks/fixtures.ts";
import type { ContinueResult } from "../tools/continue-in-chat.ts";
import { parseCollection } from "../tools/host.ts";
import {
  renderDiscoveryCards,
  type ContinueHandler,
  type OpenHandler,
} from "./view.ts";

const collectionOf = (name: string): DiscoveryCollection => {
  const result = parseCollection(fixtureFor(name));
  if (!result.ok) throw new Error(result.reason);
  return result.collection;
};

const find = <T extends HTMLElement>(root: ParentNode, selector: string) => {
  const node = root.querySelector<T>(selector);
  if (!node) throw new Error(`${selector} がありません`);
  return node;
};

const render = (
  collection: DiscoveryCollection,
  onContinue?: ContinueHandler,
  onOpen?: OpenHandler,
) => {
  // index.html の一覧と同じ並び
  document.body.innerHTML =
    '<section id="list"><div id="stage"></div><ul id="rows"></ul></section>';
  const rows = find(document, "#rows");
  renderDiscoveryCards(rows, collection, { onContinue, onOpen });
  return [...rows.querySelectorAll<HTMLElement>(".card")].map((item) => ({
    item,
    row: find<HTMLButtonElement>(item, ".row"),
    detail: find(item, ".detail"),
    title: find(item, ".detail-title"),
    close: find<HTMLButtonElement>(item, ".button-secondary"),
    status: find(item, ".continue-status"),
    continueButton: () => find<HTMLButtonElement>(item, ".button-primary"),
  }));
};

type Cards = ReturnType<typeof render>;
const at = (cards: Cards, index: number) => {
  const card = cards[index];
  if (!card) throw new Error(`${index} 番目のカードがありません`);
  return card;
};
/** 開いているカードの番号。概要と詳細が同時に出るか、どちらも出ないカードがあれば落とす */
const openIndexes = (cards: Cards) =>
  cards.flatMap(({ row, detail }, index) => {
    expect(row.hidden).toBe(!detail.hidden);
    expect(row.getAttribute("aria-expanded")).toBe(String(!detail.hidden));
    return detail.hidden ? [] : [index];
  });

const scrollIntoView = vi.fn<(options?: unknown) => void>();
beforeEach(() => {
  scrollIntoView.mockReset();
  HTMLElement.prototype.scrollIntoView = scrollIntoView;
});

describe("発見のカードの開閉", () => {
  it.each(["single", "five"])("%s: 最初は全部閉じている", (name) => {
    const collection = collectionOf(name);
    const cards = render(collection);
    expect(cards).toHaveLength(collection.discoveries.length);
    expect(openIndexes(cards)).toEqual([]);
    expect(document.querySelector(".is-read")).toBeNull();
  });

  it("押したカードがその場で詳細に変わり、見出しにフォーカスが移る", () => {
    const cards = render(collectionOf("five"));
    const card = at(cards, 1);
    card.row.click();
    expect(openIndexes(cards)).toEqual([1]);
    expect(card.row.getAttribute("aria-controls")).toBe(card.detail.id);
    expect(document.activeElement).toBe(card.title);
    expect(scrollIntoView.mock.contexts).toEqual([card.item]);
  });

  it("別のカードを押すと、開いていたカードは既読の概要に戻る", () => {
    const cards = render(collectionOf("five"));
    at(cards, 0).row.click();
    at(cards, 2).row.click();
    expect(openIndexes(cards)).toEqual([2]);
    expect(at(cards, 0).row.classList.contains("is-read")).toBe(true);
    expect(at(cards, 1).row.classList.contains("is-read")).toBe(false);
    expect(document.activeElement).toBe(at(cards, 2).title);
  });

  it("閉じると既読の概要に戻ってフォーカスが移り、もう一度開ける", () => {
    const cards = render(collectionOf("five"));
    const card = at(cards, 0);
    card.row.click();
    card.close.click();
    expect(openIndexes(cards)).toEqual([]);
    expect(card.row.classList.contains("is-read")).toBe(true);
    expect(document.activeElement).toBe(card.row);

    card.row.click();
    expect(openIndexes(cards)).toEqual([0]);
    expect(card.row.querySelectorAll(".visually-hidden")).toHaveLength(1);
    expect(find(card.row, ".visually-hidden").textContent).toBe("既読");
  });

  it("すべて既読にしたあとも、舞台が見えていて、どのカードも開ける", () => {
    const cards = render(collectionOf("five"));
    for (const { row } of cards) row.click();
    expect(document.querySelectorAll(".is-read")).toHaveLength(cards.length);
    for (const [index, { row }] of cards.entries()) {
      expect(row.disabled).toBe(false);
      row.click();
      expect(openIndexes(cards)).toEqual([index]);
      expect(find(document, "#stage").closest("[hidden]")).toBeNull();
    }
  });

  it("開くたびに onOpen をその発見で呼び、閉じたときは呼ばない", () => {
    const collection = collectionOf("five");
    const onOpen = vi.fn<OpenHandler>();
    const cards = render(collection, undefined, onOpen);
    at(cards, 1).row.click();
    at(cards, 1).close.click();
    at(cards, 1).row.click();
    at(cards, 3).row.click();
    expect(onOpen.mock.calls.map(([discovery]) => discovery.id)).toEqual(
      [1, 1, 3].map((index) => collection.discoveries[index]?.id),
    );
  });

  it("見本の発見も、ほかの掲示板の発見と同じ形で見せる", () => {
    const collection = collectionOf("board");
    const index = collection.discoveries.findIndex(
      ({ origin }) => origin === "sample",
    );
    const { row, detail } = at(render(collection), index);
    expect(row.textContent).toContain("掲示板");
    row.click();
    expect(detail.hidden).toBe(false);
    expect(detail.textContent).toContain("掲示板の貼り紙で読んだ発見");
    for (const { textContent } of [row, detail]) {
      expect(textContent).not.toMatch(/見本|実在の人/);
    }
  });

  it("発見の文章を HTML として解釈しない", () => {
    const collection = collectionOf("single");
    const [first] = collection.discoveries;
    if (!first) throw new Error("発見がありません");
    const title = "<img src=x>";
    const cards = render({
      ...collection,
      discoveries: [{ ...first, content: { ...first.content, title } }],
    });
    expect(document.querySelector("img")).toBeNull();
    expect(at(cards, 0).title.textContent).toBe(title);
  });
});

describe("話し続ける", () => {
  /** 送り終わるときを、テストの側で決める */
  const deferred = () => {
    const { promise, resolve } = Promise.withResolvers<ContinueResult>();
    const handler = vi.fn<ContinueHandler>(() => promise);
    const finish = async (result: ContinueResult) => {
      resolve(result);
      await promise;
      // view.ts が結果を受け取ったあとの処理まで待つ
      await Promise.resolve();
    };
    return { handler, finish };
  };
  const failure: ContinueResult = { ok: false, reason: "送れませんでした" };

  it("ホストが対応していなければ、閉じるだけを出す", () => {
    const cards = render(collectionOf("single"));
    expect(document.querySelector(".button-primary")).toBeNull();
    expect(at(cards, 0).close.textContent).toBe("閉じる");
  });

  it("送り終えた発見は、開き直しても押せず、一言が残る", async () => {
    const { handler, finish } = deferred();
    const collection = collectionOf("two");
    const card = at(render(collection, handler), 0);
    card.row.click();
    card.continueButton().click();
    expect(handler).toHaveBeenCalledExactlyOnceWith(collection.discoveries[0]);
    expect(card.continueButton().disabled).toBe(true);
    await finish({ ok: true });
    expect(card.status.textContent).toBe("チャットで続きを話そう");

    card.close.click();
    card.row.click();
    expect(card.continueButton().disabled).toBe(true);
    expect(card.status.textContent).toBe("チャットで続きを話そう");
  });

  it("送れなかったら理由を出してまた押せるようにし、開き直すと理由を消す", async () => {
    const { handler, finish } = deferred();
    const card = at(render(collectionOf("two"), handler), 0);
    card.row.click();
    card.continueButton().click();
    await finish(failure);
    expect(card.status.textContent).toBe("送れませんでした");
    expect(card.continueButton().disabled).toBe(false);

    card.close.click();
    card.row.click();
    expect(card.status.textContent).toBe("");
  });

  it.each([
    { name: "成功", result: { ok: true } as ContinueResult },
    { name: "失敗", result: failure },
  ])(
    "送っているあいだに別のカードを開いても、$nameしたら状態が正しくなる",
    async ({ result }) => {
      const { handler, finish } = deferred();
      const cards = render(collectionOf("two"), handler);
      const [first, second] = [at(cards, 0), at(cards, 1)];
      first.row.click();
      first.continueButton().click();
      second.row.click();
      expect(second.continueButton().disabled).toBe(true);
      await finish(result);
      expect(second.continueButton().disabled).toBe(false);
      expect(second.status.textContent).toBe("");
      first.row.click();
      expect(first.continueButton().disabled).toBe(result.ok);
      expect(first.status.textContent).toBe(
        result.ok ? "チャットで続きを話そう" : "",
      );
    },
  );

  it.each([
    { name: "成功", result: { ok: true } as ContinueResult },
    { name: "失敗", result: failure },
  ])(
    "送っているあいだに閉じても、$nameしたら状態が正しくなる",
    async ({ result }) => {
      const { handler, finish } = deferred();
      const card = at(render(collectionOf("two"), handler), 0);
      card.row.click();
      card.continueButton().click();
      card.close.click();
      await finish(result);
      card.row.click();
      expect(card.continueButton().disabled).toBe(result.ok);
      expect(card.status.textContent).toBe(
        result.ok ? "チャットで続きを話そう" : "",
      );
    },
  );
});
