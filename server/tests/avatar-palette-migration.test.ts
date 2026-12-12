import { expect, it } from "vitest";
import { paletteId } from "@alterneko/contracts";
import { manifest } from "../src/identity/avatar-manifest.ts";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";

it("本人・参加者・貼り紙の旧3種だけを元の見た目に移し、自由配色と更新情報を保つ", () => {
  const now = "2026-12-12T12:00:00Z";
  const custom = "mint1-012345ABCDEF112233445566778899";
  const values = [
    "blue-glasses",
    "pink-ribbon",
    "white-plain",
    custom,
    "unknown",
  ];
  const { sqlite } = createInMemoryD1((db, file) => {
    if (file !== "0012_avatar_palette.sql") return;
    values.forEach((value, i) => {
      const owner = "own_" + i,
        avatar = "av_" + i,
        enc = "enc_" + i;
      db.prepare("INSERT INTO users(owner_id,created_at) VALUES (?,?)").run(
        owner,
        now,
      );
      db.prepare(
        "INSERT INTO avatars(avatar_id,owner_id,display_name,preset_id,revision,created_at,updated_at) VALUES (?,?,'みけ',?,7,?,?)",
      ).run(avatar, owner, value, now, now);
      db.prepare(
        "INSERT INTO encounters(encounter_id,status,started_at) VALUES (?,'waiting',?)",
      ).run(enc, now);
      db.prepare(
        "INSERT INTO encounter_participants(encounter_id,avatar_id,seat,joined_at,appearance_preset_id,display_name) VALUES (?,?,0,?,?,'みけ')",
      ).run(enc, avatar, now, value);
      db.prepare(
        "INSERT INTO board_posts(post_id,author_avatar_id,encounter_id,did,appearance_preset_id,display_name,posted_at) VALUES (?,?,?,'試した',?,'みけ',?)",
      ).run("post_" + i, avatar, enc, value, now);
    });
  });
  const initial = paletteId(manifest.defaults);
  const rows = sqlite
    .prepare(`SELECT a.preset_id AS self,p.appearance_preset_id AS participant,b.appearance_preset_id AS post,a.revision,a.updated_at
 FROM avatars a JOIN encounter_participants p USING(avatar_id) JOIN board_posts b USING(encounter_id) ORDER BY a.avatar_id`)
    .all();
  expect(rows).toEqual(
    values.map((v, i) => {
      const color = i < 3 ? initial : v;
      return {
        self: color,
        participant: color,
        post: color,
        revision: 7,
        updated_at: now,
      };
    }),
  );
  expect(sqlite.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
});
