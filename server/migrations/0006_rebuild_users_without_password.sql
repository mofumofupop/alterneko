-- Migration number: 0006 	 2026-12-11T04:00:00.000Z

-- ログインでは何も入力させず、ニックネームとパスワードを使わなくする (ADR-012)。
-- SQLite は列の NOT NULL や CHECK を ALTER TABLE で外せないので、users を作り直す。
-- 前のユーザーは新しいログインで同じユーザーとしてつなげないので引き継がず、出会いと発見も含めて消す。
-- encounters は avatars から CASCADE で消えないので先に消し、users を消すと avatars から先は CASCADE で消える。
-- DROP TABLE は中身を消してから表を消すので、子の表が空なら外部キーの制約に引っかからない。
DELETE FROM encounters;
DELETE FROM users;
DROP TABLE users;

-- ログインするユーザー。Alterneko をはじめるたびに 1 人作る。
-- OAuth のトークンとグラントは workers-oauth-provider が OAUTH_KV に置くので、ここには入れない。
-- owner_id は内部の ID なので、ほかのユーザーや MCP App に返さない。
CREATE TABLE users (
  owner_id TEXT PRIMARY KEY CHECK (owner_id GLOB 'own_?*' AND length(owner_id) <= 64),
  created_at TEXT NOT NULL
) STRICT;