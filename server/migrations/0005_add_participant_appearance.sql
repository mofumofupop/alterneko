-- Migration number: 0005 	 2026-12-11T01:00:00.000Z

-- show_discoveries の相手の外見は、出会ったときのものを返す (ADR-018)。あとで相手が update_avatar で外見を変えても、App には出会ったときの猫を描く。
-- 出会いに入った時点の avatars.preset_id を写す。NOT NULL にするには表を作り直すことになり、events の外部キーも張り直しになるので、
-- 列は NULL を許し、既存の行は今の外見で埋める。これから入る行は start_encounter が必ず入れる。
ALTER TABLE encounter_participants ADD COLUMN appearance_preset_id TEXT CHECK (length(appearance_preset_id) BETWEEN 1 AND 64);

UPDATE encounter_participants
SET appearance_preset_id = (SELECT preset_id FROM avatars WHERE avatars.avatar_id = encounter_participants.avatar_id);
