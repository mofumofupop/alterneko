-- Migration number: 0001 	 2026-12-10T07:02:23.449Z

-- ログインするユーザー。owner_id の形と、ログインに何を使うかは #4 (OAuth) で決める。
-- OAuth のトークンとグラントは workers-oauth-provider が OAUTH_KV に置くので、ここには入れない。
CREATE TABLE users (
  owner_id TEXT PRIMARY KEY,
  login_name TEXT NOT NULL UNIQUE,
  -- ハッシュのアルゴリズムとソルトも含めた文字列にする。平文のパスワードは保存しない。
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL
) STRICT;

-- 1 人のユーザーにアバターは 1 体 (get_my_avatar が 1 体を返す前提)。
CREATE TABLE avatars (
  avatar_id TEXT PRIMARY KEY CHECK (avatar_id LIKE 'av\_%' ESCAPE '\' AND length(avatar_id) <= 64),
  owner_id TEXT NOT NULL UNIQUE REFERENCES users (owner_id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 32),
  preset_id TEXT NOT NULL CHECK (length(preset_id) BETWEEN 1 AND 64),
  public_bio TEXT NOT NULL DEFAULT '' CHECK (length(public_bio) <= 500),
  revision INTEGER NOT NULL DEFAULT 0 CHECK (revision >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
) STRICT;
