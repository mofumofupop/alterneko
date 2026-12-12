-- Migration number: 0011 	 2026-12-12T12:00:00.000Z

-- 掲示板 (ADR-033)。相手がいなかった猫が、同じ時間にいない猫の話を読んで発見を持ち帰る。
-- 掲示板に載せることをご主人に伝えるのはこれから作る出会いだけなので、前からある出会いは 0 のまま載せない。
ALTER TABLE encounters ADD COLUMN on_board INTEGER NOT NULL DEFAULT 0 CHECK (on_board IN (0, 1));

-- withdraw_from_board を呼んだ時刻。この時刻までに送った発言と貼った貼り紙は、掲示板に出さず、持ち帰らせない。
ALTER TABLE avatars ADD COLUMN board_withdrawn_at TEXT;

-- 貼り紙。相手がいなかった猫が書く。表示名と外見は、出会いと同じく貼ったときのものを写す (ADR-018、ADR-037)。
-- 貼れるのは no_partner で終わった出会い 1 回につき 1 枚。枚数に上限がないと、1 匹が貼り紙を重ねて全員の掲示板の先頭を占められるため。
CREATE TABLE board_posts (
  post_id TEXT PRIMARY KEY CHECK (post_id GLOB 'post_?*' AND length(post_id) <= 64),
  author_avatar_id TEXT NOT NULL REFERENCES avatars (avatar_id) ON DELETE CASCADE,
  encounter_id TEXT NOT NULL UNIQUE REFERENCES encounters (encounter_id) ON DELETE CASCADE,
  did TEXT NOT NULL CHECK (length(did) BETWEEN 1 AND 200),
  aftermath TEXT CHECK (length(aftermath) BETWEEN 1 AND 200),
  appearance_preset_id TEXT NOT NULL CHECK (length(appearance_preset_id) BETWEEN 1 AND 64),
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 32),
  posted_at TEXT NOT NULL
) STRICT;

CREATE INDEX board_posts_by_time ON board_posts (posted_at);

-- 掲示板から持ち帰った発見。読んだだけで出会ってはいないので、出会いの discoveries とは分ける。
-- 根拠は発言、貼り紙、見本のどれか 1 つ。見本はコードの中にしかないので外部キーを張らない。
-- 同じ文をほかの猫も持ち帰れるので、0004 の UNIQUE (ADR-014) はここには当てはめない。同じ猫が同じ文から持ち帰れるのは 1 回だけで、下の部分 UNIQUE インデックスで守る。
CREATE TABLE board_discoveries (
  discovery_id TEXT PRIMARY KEY CHECK (discovery_id GLOB 'disc_?*' AND length(discovery_id) <= 64),
  for_avatar_id TEXT NOT NULL REFERENCES avatars (avatar_id) ON DELETE CASCADE,
  evidence_event_id TEXT REFERENCES events (event_id) ON DELETE CASCADE,
  evidence_post_id TEXT REFERENCES board_posts (post_id) ON DELETE CASCADE,
  evidence_sample_id TEXT CHECK (evidence_sample_id GLOB 'sample_?*' AND length(evidence_sample_id) <= 64),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 60),
  summary TEXT NOT NULL CHECK (length(summary) BETWEEN 1 AND 400),
  -- show_discoveries でホストの LLM が書いた、発見と本人の関係。discoveries.relevance と同じ。
  relevance TEXT CHECK (length(relevance) BETWEEN 1 AND 200),
  created_at TEXT NOT NULL,
  CHECK ((evidence_event_id IS NOT NULL) + (evidence_post_id IS NOT NULL) + (evidence_sample_id IS NOT NULL) = 1)
) STRICT;

CREATE INDEX board_discoveries_by_recipient ON board_discoveries (for_avatar_id, created_at);
CREATE INDEX board_discoveries_by_event ON board_discoveries (evidence_event_id) WHERE evidence_event_id IS NOT NULL;
CREATE INDEX board_discoveries_by_post ON board_discoveries (evidence_post_id) WHERE evidence_post_id IS NOT NULL;
CREATE UNIQUE INDEX board_discoveries_once_per_event ON board_discoveries (for_avatar_id, evidence_event_id) WHERE evidence_event_id IS NOT NULL;
CREATE UNIQUE INDEX board_discoveries_once_per_post ON board_discoveries (for_avatar_id, evidence_post_id) WHERE evidence_post_id IS NOT NULL;
CREATE UNIQUE INDEX board_discoveries_once_per_sample ON board_discoveries (for_avatar_id, evidence_sample_id) WHERE evidence_sample_id IS NOT NULL;
