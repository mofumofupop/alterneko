import { DISCOVERY_COLLECTION_LIMIT } from "@alterneko/contracts";
import { describe, expect, it } from "vitest";
import { PARTNER_LIMIT } from "../src/conversation/limits.ts";

describe("数の上限", () => {
  // 発見は相手 1 人につき 1 件なので、show_discoveries に渡せる数は話す相手の人数と同じ (ADR-014)。
  it("話す相手の人数と、show_discoveries に渡せる発見の数がそろっている", () => {
    expect(DISCOVERY_COLLECTION_LIMIT).toBe(PARTNER_LIMIT);
  });
});
