-- Migration number: 0009 	 2026-12-12T05:00:00.000Z

-- end で会話を終えた発言に、終えた理由 (exhausted か unsafe) を残す (ADR-032)。
-- unsafe で終えた人には発見を求めないので、会話が終わったあとの案内と、発見を送っていない出会いの一覧で使う。
-- end を付けずに MESSAGE_LIMIT 通目で終わった発言と、前からある発言は NULL のまま。
ALTER TABLE events ADD COLUMN end_reason TEXT CHECK (end_reason IN ('exhausted', 'unsafe'));
