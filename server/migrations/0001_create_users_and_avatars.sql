-- Migration number: 0001 	 2026-12-10T07:02:23.449Z

-- ログインするユーザー。ログインはニックネームとパスワードで、初めて使うときに登録し、2 回目からは照合する (#4)。
-- OAuth のトークンとグラントは workers-oauth-provider が OAUTH_KV に置くので、ここには入れない。
-- owner_id は内部の ID なので、ほかのユーザーや MCP App に返さない。
CREATE TABLE users (
  owner_id TEXT PRIMARY KEY CHECK (owner_id GLOB 'own_?*' AND length(owner_id) <= 64),
  login_name TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(login_name) BETWEEN 1 AND 32),
  -- PBKDF2-SHA256 の回数とソルトを含めた pbkdf2$<回数>$<ソルト>$<ハッシュ> の形。平文のパスワードは保存しない。
  password_hash TEXT NOT NULL CHECK (password_hash LIKE 'pbkdf2$%'),
  created_at TEXT NOT NULL
) STRICT;

-- 1 人のユーザーにアバターは 1 体 (ADR-010)。
CREATE TABLE avatars (
  avatar_id TEXT PRIMARY KEY CHECK (avatar_id GLOB 'av_?*' AND length(avatar_id) <= 64),
  owner_id TEXT NOT NULL UNIQUE REFERENCES users (owner_id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 32),
  preset_id TEXT NOT NULL CHECK (length(preset_id) BETWEEN 1 AND 64),
  public_bio TEXT NOT NULL DEFAULT '' CHECK (length(public_bio) <= 500),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
