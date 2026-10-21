CREATE TABLE users (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin','user')), active INTEGER NOT NULL DEFAULT 1,
  password_hash TEXT, must_change_password INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, last_login TEXT
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL, created_at INTEGER NOT NULL, last_seen INTEGER NOT NULL, expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE covers (
  user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, bytes BLOB NOT NULL,
  mime TEXT NOT NULL, size INTEGER NOT NULL, hash TEXT NOT NULL,
  PRIMARY KEY(user_id,id), UNIQUE(user_id,hash)
);
CREATE TABLE songs (
  user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, data TEXT NOT NULL,
  cover_id TEXT, PRIMARY KEY(user_id,id),
  FOREIGN KEY(user_id,cover_id) REFERENCES covers(user_id,id)
);
CREATE INDEX songs_cover ON songs(user_id,cover_id);
CREATE TABLE setlists (
  user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL, name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
  PRIMARY KEY(user_id,id)
);
CREATE TABLE setlist_items (
  user_id TEXT NOT NULL, setlist_id TEXT NOT NULL, song_id TEXT NOT NULL, position INTEGER NOT NULL,
  PRIMARY KEY(user_id,setlist_id,song_id), UNIQUE(user_id,setlist_id,position),
  FOREIGN KEY(user_id,setlist_id) REFERENCES setlists(user_id,id) ON DELETE CASCADE,
  FOREIGN KEY(user_id,song_id) REFERENCES songs(user_id,id) ON DELETE CASCADE
);
CREATE INDEX items_song ON setlist_items(user_id,song_id);
CREATE TABLE user_settings (
  user_id TEXT PRIMARY KEY REFERENCES users(id), data TEXT NOT NULL
);
CREATE TABLE admin_events (
  id INTEGER PRIMARY KEY, actor_id TEXT REFERENCES users(id), target_id TEXT REFERENCES users(id),
  event TEXT NOT NULL, created_at TEXT NOT NULL
);
