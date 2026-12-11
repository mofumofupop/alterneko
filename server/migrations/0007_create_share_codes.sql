-- Migration number: 0007 	 2026-12-11T04:10:00.000Z

-- ほかの端末やホストで同じユーザーとしてつなぐための、使い捨ての共有のコード (ADR-012)。
-- コードそのものは保存せず、SHA-256 だけを置く。1 回使うと行を消す。
-- 同じユーザーが新しいコードを出すと前のコードの行を消すので、1 人に有効なコードは 1 つまで。
CREATE TABLE share_codes (
  code_hash TEXT PRIMARY KEY CHECK (length(code_hash) = 64),
  owner_id TEXT NOT NULL REFERENCES users (owner_id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

CREATE INDEX share_codes_by_owner ON share_codes (owner_id);