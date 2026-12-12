import type { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { createInMemoryD1 } from "./support/in-memory-d1.ts";

const NOW = "2026-12-12T09:00:00.000Z";

const insertParticipantAsOldWorker = (
  sqlite: DatabaseSync,
  encounterId: string,
) => {
  sqlite
    .prepare(
      "INSERT INTO encounters (encounter_id, status, started_at) VALUES (?, 'waiting', ?)",
    )
    .run(encounterId, NOW);
  sqlite
    .prepare(
      `INSERT INTO encounter_participants (encounter_id, avatar_id, seat, joined_at, appearance_preset_id)
      VALUES (?, 'av_tama', 0, ?, 'white-plain')`,
    )
    .run(encounterId, NOW);
};

it("既存の参加者と移行後に旧 Worker が保存した参加者の表示名を残す", () => {
  const { sqlite } = createInMemoryD1((db, filename) => {
    if (filename !== "0010_add_participant_display_name.sql") return;
    db.prepare(
      "INSERT INTO users (owner_id, created_at) VALUES ('own_tama', ?)",
    ).run(NOW);
    db.prepare(
      `INSERT INTO avatars (avatar_id, owner_id, display_name, preset_id, created_at, updated_at)
      VALUES ('av_tama', 'own_tama', 'たま', 'white-plain', ?, ?)`,
    ).run(NOW, NOW);
    insertParticipantAsOldWorker(db, "enc_before");
  });

  const rename = sqlite.prepare(
    "UPDATE avatars SET display_name = ? WHERE avatar_id = 'av_tama'",
  );
  rename.run("たま二世");
  insertParticipantAsOldWorker(sqlite, "enc_during");
  rename.run("たま三世");

  expect(
    sqlite
      .prepare(
        "SELECT encounter_id, display_name FROM encounter_participants ORDER BY encounter_id",
      )
      .all(),
  ).toEqual([
    { encounter_id: "enc_before", display_name: "たま" },
    { encounter_id: "enc_during", display_name: "たま二世" },
  ]);
});
