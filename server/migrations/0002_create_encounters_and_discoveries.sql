-- Migration number: 0002 	 2026-12-10T09:57:54.992Z

-- 出会い。状態の決まりは contracts の EncounterSummary と同じ (ADR-006、ADR-009)。
CREATE TABLE encounters (
  encounter_id TEXT PRIMARY KEY CHECK (encounter_id GLOB 'enc_?*' AND length(encounter_id) <= 64),
  status TEXT NOT NULL CHECK (status IN ('waiting', 'active', 'completed', 'failed', 'canceled')),
  failure_reason TEXT CHECK (failure_reason IN ('no_partner', 'timeout', 'conversation_broken')),
  started_at TEXT NOT NULL,
  ended_at TEXT,
  CHECK ((status IN ('completed', 'failed', 'canceled')) = (ended_at IS NOT NULL)),
  CHECK ((status = 'failed') = (failure_reason IS NOT NULL))
) STRICT;

-- 出会いの参加者。owner_id ではなく avatar_id で持つ (1 人にアバターは 1 体、ADR-010)。
-- seat 0 は先に waiting で待っていた側で、先に発言する (ADR-009 の仮決め)。
CREATE TABLE encounter_participants (
  encounter_id TEXT NOT NULL REFERENCES encounters (encounter_id) ON DELETE CASCADE,
  avatar_id TEXT NOT NULL REFERENCES avatars (avatar_id) ON DELETE CASCADE,
  seat INTEGER NOT NULL CHECK (seat IN (0, 1)),
  joined_at TEXT NOT NULL,
  -- submit_discoveries を受け付けた時刻。NULL は「まだ送っていない」で、「発見がなかった」ではない (ADR-009)。
  discoveries_submitted_at TEXT,
  PRIMARY KEY (encounter_id, avatar_id),
  UNIQUE (encounter_id, seat)
) STRICT;

CREATE INDEX encounter_participants_by_avatar ON encounter_participants (avatar_id);

-- 発言。1 ターンごとに保存し、sequence と created_at はサーバーが付ける (ADR-006)。
-- 次に話す人と turnCount は、発言の数と seat から決まるので列を持たない。
CREATE TABLE events (
  event_id TEXT PRIMARY KEY CHECK (event_id GLOB 'evt_?*' AND length(event_id) <= 64),
  encounter_id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence >= 1),
  author_avatar_id TEXT NOT NULL,
  text TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 2000),
  -- サーバーがこの発言に割り当てた会話の操作 (bring_in など)。サーバーの中だけで使い、ツールの結果には出さない (ADR-009)。
  move TEXT NOT NULL CHECK (length(move) BETWEEN 1 AND 64),
  ends_conversation INTEGER NOT NULL DEFAULT 0 CHECK (ends_conversation IN (0, 1)),
  created_at TEXT NOT NULL,
  UNIQUE (encounter_id, sequence),
  FOREIGN KEY (encounter_id, author_avatar_id) REFERENCES encounter_participants (encounter_id, avatar_id) ON DELETE CASCADE
) STRICT;

-- 持ち帰りの候補の発見。submit_discoveries で出会いごとに保存する (ADR-009)。
CREATE TABLE discoveries (
  discovery_id TEXT PRIMARY KEY CHECK (discovery_id GLOB 'disc_?*' AND length(discovery_id) <= 64),
  encounter_id TEXT NOT NULL,
  for_avatar_id TEXT NOT NULL,
  source_avatar_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 400),
  verification TEXT NOT NULL CHECK (verification IN ('unverified', 'supported', 'disputed')),
  -- show_discoveries でホストの LLM が書いた、発見と本人の関係。事実ではなく解釈で、呼ばれるたびに上書きする。
  relevance TEXT CHECK (length(relevance) BETWEEN 1 AND 200),
  created_at TEXT NOT NULL,
  CHECK (for_avatar_id <> source_avatar_id),
  FOREIGN KEY (encounter_id, for_avatar_id) REFERENCES encounter_participants (encounter_id, avatar_id) ON DELETE CASCADE,
  FOREIGN KEY (encounter_id, source_avatar_id) REFERENCES encounter_participants (encounter_id, avatar_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX discoveries_by_recipient ON discoveries (for_avatar_id, created_at);
CREATE INDEX discoveries_by_encounter ON discoveries (encounter_id);

-- 発見の根拠の発言。根拠が同じ出会いの source_avatar_id の発言かどうかは、DB では確かめずに submit_discoveries で確かめる (#10)。
CREATE TABLE discovery_evidence (
  discovery_id TEXT NOT NULL REFERENCES discoveries (discovery_id) ON DELETE CASCADE,
  event_id TEXT NOT NULL REFERENCES events (event_id) ON DELETE CASCADE,
  PRIMARY KEY (discovery_id, event_id)
) STRICT;

CREATE INDEX discovery_evidence_by_event ON discovery_evidence (event_id);
