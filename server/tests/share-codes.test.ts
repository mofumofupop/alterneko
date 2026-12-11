import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createShareCode,
  redeemShareCode,
  SHARE_CODE_TTL_SECONDS,
  ShareCodeSchema,
} from "../src/identity/share-codes.ts";
import { createUser } from "../src/identity/users.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";

const START = new Date("2026-12-11T00:00:00.000Z");

const advanceSeconds = (seconds: number) =>
  vi.setSystemTime(new Date(Date.now() + seconds * 1000));

const setup = async () => {
  const { db, sqlite } = createInMemoryD1();
  const ownerId = await createUser(db);
  const redeem = (code: string) =>
    redeemShareCode(db, ShareCodeSchema.parse(code));
  return { db, sqlite, ownerId, redeem };
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ShareCodeSchema", () => {
  it.each([
    { input: "7K3M-Q9TX", expected: "7K3MQ9TX" },
    { input: "7k3m q9tx", expected: "7K3MQ9TX" },
    { input: "７Ｋ３Ｍ－Ｑ９ＴＸ", expected: "7K3MQ9TX" },
    { input: "O1IL-0000", expected: "01110000" },
  ])("$input を $expected にそろえる", ({ input, expected }) => {
    expect(ShareCodeSchema.parse(input)).toBe(expected);
  });

  it.each(["7K3M-Q9T", "7K3M-Q9TXX", "7K3M-Q9TU", ""])(
    "%s は共有のコードの形ではない",
    (input) => {
      expect(ShareCodeSchema.safeParse(input).success).toBe(false);
    },
  );
});

describe("共有のコード", () => {
  it("出したコードは、ハイフンを除いて打っても使え、出したユーザーを返す", async () => {
    const { db, ownerId, redeem } = await setup();
    const { code, expiresAt } = await createShareCode(db, ownerId);
    expect(code).toMatch(/^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
    expect(expiresAt).toBe(
      new Date(START.getTime() + SHARE_CODE_TTL_SECONDS * 1000).toISOString(),
    );
    expect(await redeem(code.replace("-", "").toLowerCase())).toBe(ownerId);
  });

  it("コードそのものは保存しない", async () => {
    const { db, sqlite, ownerId } = await setup();
    const { code } = await createShareCode(db, ownerId);
    const stored = JSON.stringify(
      sqlite.prepare("SELECT * FROM share_codes").all(),
    );
    expect(stored).not.toContain(code.replace("-", ""));
  });

  it("1 回使うと、もう使えない", async () => {
    const { db, ownerId, redeem } = await setup();
    const { code } = await createShareCode(db, ownerId);
    await redeem(code);
    expect(await redeem(code)).toBeNull();
  });

  it("期限の直前までは使え、期限を過ぎると使えない", async () => {
    const { db, ownerId, redeem } = await setup();
    const first = await createShareCode(db, ownerId);
    advanceSeconds(SHARE_CODE_TTL_SECONDS - 1);
    expect(await redeem(first.code)).toBe(ownerId);

    const second = await createShareCode(db, ownerId);
    advanceSeconds(SHARE_CODE_TTL_SECONDS);
    expect(await redeem(second.code)).toBeNull();
  });

  it("新しいコードを出すと、前のコードは使えなくなる", async () => {
    const { db, ownerId, redeem } = await setup();
    const old = await createShareCode(db, ownerId);
    const latest = await createShareCode(db, ownerId);
    expect(await redeem(old.code)).toBeNull();
    expect(await redeem(latest.code)).toBe(ownerId);
  });

  it("ほかのユーザーのコードは、新しいコードを出しても消えない", async () => {
    const { db, ownerId, redeem } = await setup();
    const other = await createUser(db);
    const otherCode = await createShareCode(db, other);
    await createShareCode(db, ownerId);
    expect(await redeem(otherCode.code)).toBe(other);
  });

  it("出していないコードには null を返す", async () => {
    const { db, ownerId, redeem } = await setup();
    const { code } = await createShareCode(db, ownerId);
    const wrong = code.startsWith("0") ? "1111-1111" : "0000-0000";
    expect(await redeem(wrong)).toBeNull();
  });
});
