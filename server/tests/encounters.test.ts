import { type EncounterId, OwnerIdSchema } from "@alterneko/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  getEncounter,
  startEncounter,
  WAITING_TIMEOUT_SECONDS,
} from "../src/encounters/encounters.ts";
import { getOrCreateAvatar } from "../src/identity/avatars.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";

const START = new Date("2026-12-11T00:00:00.000Z");

const setup = () => {
  const { db, sqlite } = createInMemoryD1();
  const createAvatar = async (name: string) => {
    const ownerId = OwnerIdSchema.parse(`own_${name}`);
    sqlite
      .prepare(
        "INSERT INTO users (owner_id, login_name, password_hash, created_at) VALUES (?, ?, 'pbkdf2$test', ?)",
      )
      .run(ownerId, name, START.toISOString());
    return (await getOrCreateAvatar(db, ownerId)).avatarId;
  };
  return { db, createAvatar };
};

const advanceSeconds = (seconds: number) =>
  vi.setSystemTime(new Date(Date.now() + seconds * 1000));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(START);
});

afterEach(() => {
  vi.useRealTimers();
});

describe("startEncounter", () => {
  it("待っている人がいなければ、閲覧者だけの waiting を作る", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");

    const summary = await startEncounter(db, alice);

    expect(summary).toMatchObject({
      status: "waiting",
      participants: [{ avatarId: alice }],
      turnCount: 0,
      startedAt: START.toISOString(),
    });
    expect(summary.endedAt).toBeUndefined();
  });

  it("waiting がある人がもう一度呼ぶと、新しく作らずに同じ出会いを返す", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");

    const first = await startEncounter(db, alice);
    const second = await startEncounter(db, alice);

    expect(second.encounterId).toBe(first.encounterId);
    expect(second.status).toBe("waiting");
  });

  it("2 人目は待っている出会いに入って active にし、参加者は先に待っていた人から並ぶ", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");

    const waiting = await startEncounter(db, alice);
    advanceSeconds(5);
    const joined = await startEncounter(db, bob);

    expect(joined.encounterId).toBe(waiting.encounterId);
    expect(joined.status).toBe("active");
    expect(joined.participants.map((p) => p.avatarId)).toEqual([alice, bob]);
    expect(joined.startedAt).toBe(waiting.startedAt);
  });

  it("active の人がもう一度呼ぶと、その出会いを返す", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const { encounterId } = await startEncounter(db, alice);
    await startEncounter(db, bob);

    const again = await startEncounter(db, alice);

    expect(again.encounterId).toBe(encounterId);
    expect(again.status).toBe("active");
  });

  it("3 人目は active の出会いには入らず、新しい waiting を作る", async () => {
    const { db, createAvatar } = setup();
    const [alice, bob, carol] = await Promise.all(
      ["alice", "bob", "carol"].map(createAvatar),
    );
    const pair = await startEncounter(db, alice);
    await startEncounter(db, bob);

    const third = await startEncounter(db, carol);

    expect(third.encounterId).not.toBe(pair.encounterId);
    expect(third.status).toBe("waiting");
    expect(third.participants.map((p) => p.avatarId)).toEqual([carol]);
  });

  it("期限を過ぎた waiting とは組まず、2 人目は新しい waiting を作る", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const stale = await startEncounter(db, alice);
    advanceSeconds(WAITING_TIMEOUT_SECONDS);

    const fresh = await startEncounter(db, bob);

    expect(fresh.encounterId).not.toBe(stale.encounterId);
    expect(fresh.status).toBe("waiting");
    expect(await getEncounter(db, alice, stale.encounterId)).toMatchObject({
      status: "failed",
      failureReason: "no_partner",
    });
  });

  it("no_partner で失敗したあとは、新しい出会いを始められる", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const stale = await startEncounter(db, alice);
    advanceSeconds(WAITING_TIMEOUT_SECONDS);

    const retry = await startEncounter(db, alice);

    expect(retry.encounterId).not.toBe(stale.encounterId);
    expect(retry.status).toBe("waiting");
  });
});

describe("getEncounter", () => {
  it("期限の 1 秒前までは waiting のまま", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const { encounterId } = await startEncounter(db, alice);
    advanceSeconds(WAITING_TIMEOUT_SECONDS - 1);

    expect(await getEncounter(db, alice, encounterId)).toMatchObject({
      status: "waiting",
    });
  });

  it("期限を過ぎた waiting は、読んだときに failed (no_partner) になり、その時刻が endedAt に入る", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const { encounterId } = await startEncounter(db, alice);
    advanceSeconds(WAITING_TIMEOUT_SECONDS + 30);

    expect(await getEncounter(db, alice, encounterId)).toMatchObject({
      status: "failed",
      failureReason: "no_partner",
      endedAt: new Date(Date.now()).toISOString(),
    });
  });

  it("参加していない人には、ほかの人の出会いを返さない", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const mallory = await createAvatar("mallory");
    const { encounterId } = await startEncounter(db, alice);

    expect(await getEncounter(db, mallory, encounterId)).toBeNull();
  });

  it("ない encounterId には null を返す", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");

    expect(
      await getEncounter(db, alice, "enc_missing" as EncounterId),
    ).toBeNull();
  });
});
