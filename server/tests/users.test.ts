import { describe, expect, it } from "vitest";
import {
  getOrCreateAvatar,
  INITIAL_DISPLAY_NAME,
} from "../src/identity/avatars.ts";
import { createUser } from "../src/identity/users.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";

describe("createUser", () => {
  it("新しいユーザーと、表示名の決まっていないアバターを作る", async () => {
    const { db, sqlite } = createInMemoryD1();
    const ownerId = await createUser(db);
    expect(sqlite.prepare("SELECT owner_id FROM users").all()).toEqual([
      { owner_id: ownerId },
    ]);
    expect(
      sqlite.prepare("SELECT owner_id, display_name FROM avatars").all(),
    ).toEqual([{ owner_id: ownerId, display_name: INITIAL_DISPLAY_NAME }]);
  });

  it("呼ぶたびに別のユーザーとアバターを作る", async () => {
    const { db } = createInMemoryD1();
    const first = await createUser(db);
    const second = await createUser(db);
    expect(second).not.toBe(first);
    expect((await getOrCreateAvatar(db, second)).avatarId).not.toBe(
      (await getOrCreateAvatar(db, first)).avatarId,
    );
  });
});
