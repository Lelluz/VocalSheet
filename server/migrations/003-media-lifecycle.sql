CREATE TABLE IF NOT EXISTS media_pins (
  token TEXT NOT NULL, storage_key TEXT NOT NULL, expires_at INTEGER NOT NULL,
  PRIMARY KEY(token,storage_key)
);
CREATE TABLE IF NOT EXISTS installation (id TEXT PRIMARY KEY);
INSERT INTO installation SELECT lower(hex(randomblob(16))) WHERE NOT EXISTS (SELECT 1 FROM installation);
