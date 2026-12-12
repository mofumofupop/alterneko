import { describe, expect, it } from "vitest";
import { createReadState } from "./read-state.ts";

describe("createReadState", () => {
  it("開いた直後はすべて未読", () => {
    const read = createReadState(["disc_1", "disc_2"]);
    expect(read.isRead("disc_1")).toBe(false);
    expect(read.hasUnread()).toBe(true);
  });

  it("詳細を開いた発見だけを既読にする", () => {
    const read = createReadState(["disc_1", "disc_2"]);
    read.markRead("disc_1");
    expect(read.isRead("disc_1")).toBe(true);
    expect(read.isRead("disc_2")).toBe(false);
    expect(read.hasUnread()).toBe(true);
  });

  it("すべて開くと未読はなくなる", () => {
    const read = createReadState(["disc_1", "disc_2"]);
    read.markRead("disc_2");
    read.markRead("disc_1");
    read.markRead("disc_1");
    expect(read.hasUnread()).toBe(false);
  });

  it("一覧にない発見を既読にしても、未読の数は変わらない", () => {
    const read = createReadState(["disc_1"]);
    read.markRead("disc_9");
    expect(read.hasUnread()).toBe(true);
  });
});
