import { type EncounterId, OwnerIdSchema } from "@alterneko/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EARLY_END_FROM_SEQUENCE,
  LONG_POLL_SECONDS,
  MESSAGE_LIMIT,
} from "../src/conversation/limits.ts";
import {
  CONVERSATION_IDLE_SECONDS,
  CONVERSATION_TIMEOUT_SECONDS,
  getEncounter,
  sendEncounterMessage,
  startEncounter,
  WAITING_TIMEOUT_SECONDS,
  waitForProgress,
} from "../src/encounters/encounters.ts";
import type { EndReason } from "../src/encounters/message-rules.ts";
import { getOrCreateAvatar } from "../src/identity/avatars.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";
import { messageText } from "./support/messages.ts";

const start = async (...args: Parameters<typeof startEncounter>) =>
  (await startEncounter(...args)).summary;
const get = async (...args: Parameters<typeof getEncounter>) =>
  (await getEncounter(...args))?.summary ?? null;

const START = new Date("2026-12-11T00:00:00.000Z");

const setup = () => {
  const { db, sqlite } = createInMemoryD1();
  const createAvatar = async (name: string) => {
    const ownerId = OwnerIdSchema.parse(`own_${name}`);
    sqlite
      .prepare("INSERT INTO users (owner_id, created_at) VALUES (?, ?)")
      .run(ownerId, START.toISOString());
    return (await getOrCreateAvatar(db, ownerId)).avatarId;
  };
  return { db, sqlite, createAvatar };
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

    const summary = await start(db, alice);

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

    const first = await start(db, alice);
    const second = await start(db, alice);

    expect(second.encounterId).toBe(first.encounterId);
    expect(second.status).toBe("waiting");
  });

  it("2 人目は待っている出会いに入って active にし、参加者は先に待っていた人から並ぶ", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");

    const waiting = await start(db, alice);
    advanceSeconds(5);
    const joined = await start(db, bob);

    expect(joined.encounterId).toBe(waiting.encounterId);
    expect(joined.status).toBe("active");
    expect(joined.participants.map((p) => p.avatarId)).toEqual([alice, bob]);
    expect(joined.startedAt).toBe(waiting.startedAt);
  });

  it("active の人がもう一度呼ぶと、その出会いを返す", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const { encounterId } = await start(db, alice);
    await start(db, bob);

    const again = await start(db, alice);

    expect(again.encounterId).toBe(encounterId);
    expect(again.status).toBe("active");
  });

  it("3 人目は active の出会いには入らず、新しい waiting を作る", async () => {
    const { db, createAvatar } = setup();
    const [alice, bob, carol] = await Promise.all(
      ["alice", "bob", "carol"].map(createAvatar),
    );
    const pair = await start(db, alice);
    await start(db, bob);

    const third = await start(db, carol);

    expect(third.encounterId).not.toBe(pair.encounterId);
    expect(third.status).toBe("waiting");
    expect(third.participants.map((p) => p.avatarId)).toEqual([carol]);
  });

  it("期限を過ぎた waiting とは組まず、2 人目は新しい waiting を作る", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const stale = await start(db, alice);
    advanceSeconds(WAITING_TIMEOUT_SECONDS);

    const fresh = await start(db, bob);

    expect(fresh.encounterId).not.toBe(stale.encounterId);
    expect(fresh.status).toBe("waiting");
    expect(await get(db, alice, stale.encounterId)).toMatchObject({
      status: "failed",
      failureReason: "no_partner",
    });
  });

  it("no_partner で失敗したあとは、新しい出会いを始められる", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const stale = await start(db, alice);
    advanceSeconds(WAITING_TIMEOUT_SECONDS);

    const retry = await start(db, alice);

    expect(retry.encounterId).not.toBe(stale.encounterId);
    expect(retry.status).toBe("waiting");
  });
});

describe("getEncounter", () => {
  it("期限の 1 秒前までは waiting のまま", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const { encounterId } = await start(db, alice);
    advanceSeconds(WAITING_TIMEOUT_SECONDS - 1);

    expect(await get(db, alice, encounterId)).toMatchObject({
      status: "waiting",
    });
  });

  it("期限を過ぎた waiting は、読んだときに failed (no_partner) になり、その時刻が endedAt に入る", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const { encounterId } = await start(db, alice);
    advanceSeconds(WAITING_TIMEOUT_SECONDS + 30);

    expect(await get(db, alice, encounterId)).toMatchObject({
      status: "failed",
      failureReason: "no_partner",
      endedAt: new Date(Date.now()).toISOString(),
    });
  });

  it("参加していない人には、ほかの人の出会いを返さない", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const mallory = await createAvatar("mallory");
    const { encounterId } = await start(db, alice);

    expect(await get(db, mallory, encounterId)).toBeNull();
  });

  it("ない encounterId には null を返す", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");

    expect(await get(db, alice, "enc_missing" as EncounterId)).toBeNull();
  });
});

describe("sendEncounterMessage", () => {
  const pair = async () => {
    const { db, sqlite, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    // bob が先に待ち、あとから入った alice が 1 通目を送る (#50)。
    const { encounterId } = await start(db, bob);
    await start(db, alice);
    const send = (
      author: typeof alice,
      label: string,
      end = false,
      endReason: EndReason = "exhausted",
    ) =>
      sendEncounterMessage(db, author, encounterId, {
        text: messageText(label),
        end,
        endReason,
      });
    // 3 通交わして、次に alice が 4 通目を送る番にする。
    const exchangeThree = async () => {
      await send(alice, "1 通目");
      await send(bob, "2 通目");
      await send(alice, "3 通目");
    };
    const moves = () =>
      sqlite
        .prepare(
          "SELECT sequence, move, ends_conversation FROM events ORDER BY sequence",
        )
        .all();
    return { db, sqlite, alice, bob, encounterId, send, moves, exchangeThree };
  };

  it("あとから入った人が 1 通目を送ると保存され、会話は続く", async () => {
    const { alice, send } = await pair();

    const result = await send(alice, "こんにちは");

    expect(result).toMatchObject({ ok: true, ended: false });
    expect(result.ok && result.conversation.events).toMatchObject([
      { sequence: 1, seat: 1, text: messageText("こんにちは") },
    ]);
    expect(result.ok && result.conversation.summary).toMatchObject({
      status: "active",
      turnCount: 1,
    });
  });

  // デプロイのときに進んでいる会話の手番が途中で入れ替わらないようにする (PR #53 のレビュー)。
  it("0008 より前に作った出会い (first_speaker_seat が 0) は、先に待っていた人から話す", async () => {
    const { db, sqlite, alice, bob, encounterId, send } = await pair();
    sqlite.prepare("UPDATE encounters SET first_speaker_seat = 0").run();

    expect(await send(alice, "1 通目")).toEqual({
      ok: false,
      reason: "not_your_turn",
    });
    expect(await send(bob, "1 通目")).toMatchObject({ ok: true });
    expect((await getEncounter(db, alice, encounterId))?.firstSpeakerSeat).toBe(
      0,
    );
  });

  it("新しく作った出会いは、先に話す席を 1 で保存する", async () => {
    const { sqlite } = await pair();
    expect(
      sqlite.prepare("SELECT first_speaker_seat FROM encounters").all(),
    ).toEqual([{ first_speaker_seat: 1 }]);
  });

  it("下限より短い発言は invalid_input にし、保存しない (ADR-027)", async () => {
    const { db, alice, encounterId } = await pair();

    const result = await sendEncounterMessage(db, alice, encounterId, {
      text: "はい",
      end: false,
    });

    expect(result).toMatchObject({ ok: false, reason: "invalid_input" });
    expect((await get(db, alice, encounterId))?.turnCount).toBe(0);
  });

  it("相手の最後の発言と同じ文は invalid_input にし、保存しない (ADR-027)", async () => {
    const { db, alice, bob, encounterId, send } = await pair();
    await send(alice, "1 通目");

    expect(await send(bob, "1 通目")).toMatchObject({
      ok: false,
      reason: "invalid_input",
    });
    expect((await get(db, alice, encounterId))?.turnCount).toBe(1);
  });

  it("相手の番に送ると not_your_turn になり、保存しない", async () => {
    const { db, alice, bob, encounterId, send } = await pair();

    expect(await send(bob, "先に話す")).toEqual({
      ok: false,
      reason: "not_your_turn",
    });
    await send(alice, "1 通目");
    expect(await send(alice, "続けて送る")).toEqual({
      ok: false,
      reason: "not_your_turn",
    });
    expect((await get(db, alice, encounterId))?.turnCount).toBe(1);
  });

  it("参加していない人は not_found、waiting の出会いには encounter_not_active", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const mallory = await createAvatar("mallory");
    const { encounterId } = await start(db, alice);
    const message = { text: "…", end: false };

    expect(
      await sendEncounterMessage(db, mallory, encounterId, message),
    ).toEqual({ ok: false, reason: "not_found" });
    expect(await sendEncounterMessage(db, alice, encounterId, message)).toEqual(
      { ok: false, reason: "encounter_not_active" },
    );
  });

  it(`${MESSAGE_LIMIT} 通目で completed になり、それ以上は送れない`, async () => {
    const { alice, bob, send } = await pair();
    const results = [];
    for (const sequence of Array.from(
      { length: MESSAGE_LIMIT },
      (_, i) => i + 1,
    )) {
      results.push(await send(sequence % 2 === 1 ? alice : bob, `${sequence}`));
    }

    expect(results.map((result) => result.ok && result.ended)).toEqual([
      ...Array.from({ length: MESSAGE_LIMIT - 1 }, () => false),
      true,
    ]);
    const last = results.at(-1);
    expect(last?.ok === true && last.conversation.summary).toMatchObject({
      status: "completed",
      turnCount: MESSAGE_LIMIT,
      discoveriesSubmitted: false,
    });
    expect(await send(bob, "まだ話す")).toEqual({
      ok: false,
      reason: "encounter_not_active",
    });
  });

  it(`${EARLY_END_FROM_SEQUENCE} 通目で end を true にして送ると、途中でも completed になる`, async () => {
    const { bob, send, exchangeThree } = await pair();
    await exchangeThree();

    const result = await send(bob, "ここで終える", true);

    expect(result).toMatchObject({ ok: true, ended: true });
    expect(result.ok && result.conversation.summary.status).toBe("completed");
  });

  it("end で早く終えた発言には、操作ではなく last を記録する", async () => {
    const { bob, send, moves, exchangeThree } = await pair();
    await exchangeThree();

    await send(bob, "ここで終える", true);

    expect(moves().at(-1)).toEqual({
      sequence: 4,
      move: "last",
      ends_conversation: 1,
    });
  });

  it(`${EARLY_END_FROM_SEQUENCE} 通目より前の end は invalid_input にし、保存しない (ADR-027)`, async () => {
    const { db, alice, bob, encounterId, send } = await pair();
    await send(alice, "1 通目");
    await send(bob, "2 通目");

    const result = await send(alice, "ここで終える", true);

    expect(result).toMatchObject({ ok: false, reason: "invalid_input" });
    expect(await get(db, alice, encounterId)).toMatchObject({
      status: "active",
      turnCount: 2,
    });
  });

  it(`endReason が unsafe なら、${EARLY_END_FROM_SEQUENCE} 通目より前でも終えられる`, async () => {
    const { alice, bob, send } = await pair();
    await send(alice, "1 通目");

    const result = await send(bob, "秘密は話さない", true, "unsafe");

    expect(result).toMatchObject({ ok: true, ended: true });
  });

  it("1 通目の end は無視し、会話を続ける", async () => {
    const { alice, send, moves } = await pair();

    const result = await send(alice, "はじめまして", true);

    expect(result).toMatchObject({ ok: true, ended: false });
    expect(result.ok && result.conversation.summary.status).toBe("active");
    expect(moves()).toEqual([
      { sequence: 1, move: "first", ends_conversation: 0 },
    ]);
  });

  it("同じ番の発言が同時に 2 つ届いたら、1 つだけ保存し、もう一方は not_your_turn にする", async () => {
    const { db, alice, send, moves } = await pair();
    const batch = vi.spyOn(db, "batch");

    const results = await Promise.all([
      send(alice, "1 つ目"),
      send(alice, "2 つ目"),
    ]);

    expect(results.map((result) => (result.ok ? "ok" : result.reason))).toEqual(
      ["ok", "not_your_turn"],
    );
    expect(moves()).toHaveLength(1);
    // どちらも読む batch で 0 通を見てから書く batch まで進み、一意制約で片方が保存されなかったことを確かめる。
    // 読む段階で not_your_turn になっていれば、書く batch と読み直しの batch は 1 回ずつ少ない。
    expect(batch).toHaveBeenCalledTimes(6);
  });

  it(`番の人が ${CONVERSATION_IDLE_SECONDS} 秒送らないと conversation_broken になる`, async () => {
    const { db, alice, encounterId, send } = await pair();
    await send(alice, "1 通目");
    advanceSeconds(CONVERSATION_IDLE_SECONDS - 1);
    expect((await get(db, alice, encounterId))?.status).toBe("active");

    advanceSeconds(1);

    expect(await get(db, alice, encounterId)).toMatchObject({
      status: "failed",
      failureReason: "conversation_broken",
    });
  });

  it("conversation_broken では、どちらが黙ったかを閲覧者ごとに返す (#50)", async () => {
    const { db, alice, bob, encounterId, send } = await pair();
    await send(alice, "1 通目");
    advanceSeconds(CONVERSATION_IDLE_SECONDS);

    expect((await getEncounter(db, bob, encounterId))?.silent).toBe("self");
    expect((await getEncounter(db, alice, encounterId))?.silent).toBe(
      "partner",
    );
  });

  it("組んでから 1 通も送られないときも、組んだ時刻から数えて conversation_broken になる", async () => {
    const { db, alice, encounterId } = await pair();
    advanceSeconds(CONVERSATION_IDLE_SECONDS);

    expect(await get(db, alice, encounterId)).toMatchObject({
      status: "failed",
      failureReason: "conversation_broken",
    });
    expect((await start(db, alice)).encounterId).not.toBe(encounterId);
  });

  it("止まった会話は、次に呼ばれたのが全体の上限を過ぎてからでも conversation_broken になる", async () => {
    const { db, alice, encounterId, send } = await pair();
    await send(alice, "1 通目");
    advanceSeconds(CONVERSATION_TIMEOUT_SECONDS + 60);

    expect(await get(db, alice, encounterId)).toMatchObject({
      status: "failed",
      failureReason: "conversation_broken",
    });
  });

  it("全体の上限が、止まった会話の期限より先に来ていたら timeout になる", async () => {
    const { db, sqlite, alice, encounterId, send } = await pair();
    await send(alice, "1 通目");
    // 今の数値では 7 通のうちにこうはならないので、最後の発言を上限の直前に動かして作る。
    const lastMessageAt = new Date(
      START.getTime() + (CONVERSATION_TIMEOUT_SECONDS - 60) * 1000,
    );
    sqlite
      .prepare("UPDATE events SET created_at = ?")
      .run(lastMessageAt.toISOString());
    advanceSeconds(CONVERSATION_TIMEOUT_SECONDS + CONVERSATION_IDLE_SECONDS);

    expect(await get(db, alice, encounterId)).toMatchObject({
      status: "failed",
      failureReason: "timeout",
    });
  });
});

// ホストの LLM は自分で 10 秒待てず、呼び直しの途中で止まることもあるので、サーバーで待ってから返す (#50)。
describe("waitForProgress", () => {
  const LONG_POLL_MS = LONG_POLL_SECONDS * 1000;

  const pairForWait = async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const { encounterId } = await start(db, bob);
    await start(db, alice);
    return { db, alice, bob, encounterId };
  };

  const read = async (
    db: D1Database,
    avatarId: Parameters<typeof getEncounter>[1],
    encounterId: EncounterId,
  ) => (await getEncounter(db, avatarId, encounterId))!;

  // 待つあいだに経った時間だけ時計を進める。onSleep で、待っているあいだに相手がしたことを再現する。
  const fakeSleep = (onSleep?: (calls: number) => Promise<void>) => {
    const sleep = vi.fn(async (ms: number) => {
      advanceSeconds(ms / 1000);
      await onSleep?.(sleep.mock.calls.length);
    });
    return sleep;
  };

  it("自分の番なら待たずに返す", async () => {
    const { db, alice, encounterId } = await pairForWait();
    const sleep = fakeSleep();

    const conversation = await waitForProgress(
      db,
      alice,
      await read(db, alice, encounterId),
      {
        sleep,
      },
    );

    expect(conversation?.summary.status).toBe("active");
    expect(sleep).not.toHaveBeenCalled();
  });

  it("相手の番のあいだは待ち、相手が送ったら自分の番として返す", async () => {
    const { db, alice, bob, encounterId } = await pairForWait();
    const sleep = fakeSleep(async (calls) => {
      if (calls === 2) {
        await sendEncounterMessage(db, alice, encounterId, {
          text: messageText("1 通目"),
          end: false,
        });
      }
    });

    const conversation = await waitForProgress(
      db,
      bob,
      await read(db, bob, encounterId),
      {
        sleep,
      },
    );

    expect(conversation?.summary.turnCount).toBe(1);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it(`何も起きなければ、${LONG_POLL_SECONDS} 秒で相手の番のまま返す`, async () => {
    const { db, bob, encounterId } = await pairForWait();
    const sleep = fakeSleep();
    const startedAt = Date.now();

    const conversation = await waitForProgress(
      db,
      bob,
      await read(db, bob, encounterId),
      {
        sleep,
      },
    );

    expect(conversation?.summary).toMatchObject({
      status: "active",
      turnCount: 0,
    });
    expect(Date.now() - startedAt).toBe(LONG_POLL_MS);
  });

  // 無料プランの CPU の上限は呼び出し 1 回ごとにかかるので、待つあいだは軽い SQL だけで変化を確かめる (#50)。
  it("待つあいだは会話全体を読み直さず、最初と最後の 2 回だけ読む", async () => {
    const { db, bob, encounterId } = await pairForWait();
    const batch = vi.spyOn(db, "batch");
    const prepare = vi.spyOn(db, "prepare");
    const sleep = fakeSleep();

    await waitForProgress(db, bob, await read(db, bob, encounterId), { sleep });

    expect(batch).toHaveBeenCalledTimes(2);
    const progressReads = prepare.mock.calls.filter(([sql]) =>
      sql.includes("AS event_count"),
    );
    expect(progressReads).toHaveLength(6);
    expect(sleep.mock.calls[0]).toEqual([2000]);
  });

  it("返すときの読み直しで待機期限切れを反映する", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const { encounterId } = await start(db, alice);
    advanceSeconds(WAITING_TIMEOUT_SECONDS - 5);

    const conversation = await waitForProgress(
      db,
      alice,
      await read(db, alice, encounterId),
      { sleep: fakeSleep() },
    );

    expect(conversation.summary).toMatchObject({
      status: "failed",
      failureReason: "no_partner",
    });
  });

  // 1 通目を送るのはあとから入った側なので、組めた時点で返すと、待っていた側はもう一度呼ぶことになる (#61 のレビュー)。
  it("相手を探しているあいだも待ち、組めてもまだ相手の番なら、相手の 1 通目が来るまで待つ", async () => {
    const { db, createAvatar } = setup();
    const alice = await createAvatar("alice");
    const bob = await createAvatar("bob");
    const { encounterId } = await start(db, bob);
    const sleep = fakeSleep(async (calls) => {
      if (calls === 1) {
        await start(db, alice);
      }
      if (calls === 2) {
        await sendEncounterMessage(db, alice, encounterId, {
          text: messageText("1 通目"),
          end: false,
        });
      }
    });

    const conversation = await waitForProgress(
      db,
      bob,
      await read(db, bob, encounterId),
      { sleep },
    );

    expect(conversation.summary).toMatchObject({
      status: "active",
      turnCount: 1,
    });
    expect(sleep).toHaveBeenCalledTimes(2);
  });
});
