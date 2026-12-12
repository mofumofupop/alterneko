import { OwnerIdSchema, paletteId } from "@alterneko/contracts";
import { describe, expect, it } from "vitest";
import {
  getOrCreateAvatar,
  INITIAL_DISPLAY_NAME,
  previewPalette,
  updateAvatar,
} from "../src/identity/avatars.ts";
import { initialPalette } from "../src/identity/avatar-manifest.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";

const ownerId = OwnerIdSchema.parse("own_mike");

const setup = async () => {
  const { db, sqlite } = createInMemoryD1();
  sqlite
    .prepare(
      "INSERT INTO users (owner_id, created_at) VALUES (?, '2026-12-11T00:00:00.000Z')",
    )
    .run(ownerId);
  const created = await getOrCreateAvatar(db, ownerId);
  return { db, created };
};

describe("updateAvatar", () => {
  it("初めて作ったアバターの表示名は、まだ決まっていないことを表す名前にする", async () => {
    const { created } = await setup();
    expect(created.displayName).toBe(INITIAL_DISPLAY_NAME);
  });

  it("表示名だけを渡すと、外見は変えずに表示名を変えて revision を上げる", async () => {
    const { db, created } = await setup();
    const result = await updateAvatar(
      db,
      ownerId,
      { displayName: "みけ" },
      created.revision,
    );
    expect(result).toEqual({
      ok: true,
      avatar: {
        ...created,
        displayName: "みけ",
        revision: created.revision + 1,
      },
    });
  });

  it("外見だけを渡すと、表示名は変えない", async () => {
    const { db, created } = await setup();
    await updateAvatar(db, ownerId, { displayName: "みけ" }, 0);
    const result = await updateAvatar(
      db,
      ownerId,
      { parts: { hair: "#DD88AA" } },
      1,
    );
    expect(result.ok && result.avatar).toMatchObject({
      displayName: "みけ",
      parts: { hair: "#DD88AA" },
      revision: 2,
    });
    expect(created.parts.hair).not.toBe("#DD88AA");
  });

  it("revision が古ければ変えずに、保存されている revision を返す", async () => {
    const { db } = await setup();
    await updateAvatar(db, ownerId, { displayName: "みけ" }, 0);
    const result = await updateAvatar(db, ownerId, { displayName: "しろ" }, 0);
    expect(result).toEqual({
      ok: false,
      reason: "revision_conflict",
      currentRevision: 1,
    });
    expect((await getOrCreateAvatar(db, ownerId)).displayName).toBe("みけ");
  });
});

describe("previewPalette", () => {
  it("指定した色だけを、保存されている配色に重ねる", async () => {
    const { db, created } = await setup();
    await updateAvatar(db, ownerId, { parts: { skirt: "#224488" } }, 0);
    expect(await previewPalette(db, ownerId, { hair: "#dd88aa" })).toBe(
      paletteId({ ...created.parts, skirt: "#224488", hair: "#DD88AA" }),
    );
  });

  it("色を省くと、保存されている配色を返す", async () => {
    const { db, created } = await setup();
    await updateAvatar(db, ownerId, { parts: { skirt: "#224488" } }, 0);
    expect(await previewPalette(db, ownerId)).toBe(
      paletteId({ ...created.parts, skirt: "#224488" }),
    );
  });

  it("アバターがまだなければ、作らずに初期配色を返す", async () => {
    const { db, sqlite } = createInMemoryD1();
    expect(await previewPalette(db, ownerId)).toBe(initialPalette);
    expect(sqlite.prepare("SELECT * FROM avatars").all()).toEqual([]);
  });
});
