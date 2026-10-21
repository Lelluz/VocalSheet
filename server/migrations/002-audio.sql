CREATE TABLE audio_assets (
  user_id TEXT NOT NULL REFERENCES users(id), id TEXT NOT NULL,
  storage_key TEXT NOT NULL UNIQUE, name TEXT NOT NULL, mime TEXT NOT NULL,
  size INTEGER NOT NULL CHECK(size > 0), hash TEXT NOT NULL,
  duration REAL NOT NULL CHECK(duration > 0), source TEXT NOT NULL,
  created_at TEXT NOT NULL, PRIMARY KEY(user_id,id)
);
CREATE TABLE song_audio (
  user_id TEXT NOT NULL, song_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('original','instrumental')), asset_id TEXT NOT NULL,
  PRIMARY KEY(user_id,song_id,role),
  FOREIGN KEY(user_id,song_id) REFERENCES songs(user_id,id) ON DELETE CASCADE,
  FOREIGN KEY(user_id,asset_id) REFERENCES audio_assets(user_id,id)
);
CREATE INDEX song_audio_asset ON song_audio(user_id,asset_id);
