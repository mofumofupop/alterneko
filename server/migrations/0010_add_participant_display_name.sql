-- Migration number: 0010 	 2026-12-12T09:00:00.000Z

-- show_discoveries で、相手の猫の表示名を出会ったときのもので返す (ADR-037)。外見と同じく、あとで相手が update_avatar で名前を変えても、App には出会ったときの名前を出す (ADR-018)。
-- 移行前の出会いに当時の名前は残っていないので、既存の行は移行時点の表示名で埋める。
ALTER TABLE encounter_participants ADD COLUMN display_name TEXT CHECK (length(display_name) BETWEEN 1 AND 32);

UPDATE encounter_participants
SET display_name = (SELECT display_name FROM avatars WHERE avatars.avatar_id = encounter_participants.avatar_id);

-- DB を先に移行するので、旧 Worker が名前を省いたときも参加時点の名前を残す。
CREATE TRIGGER encounter_participant_capture_display_name
AFTER INSERT ON encounter_participants
WHEN NEW.display_name IS NULL
BEGIN
  UPDATE encounter_participants
  SET display_name = (SELECT display_name FROM avatars WHERE avatar_id = NEW.avatar_id)
  WHERE encounter_id = NEW.encounter_id AND avatar_id = NEW.avatar_id;
END;
