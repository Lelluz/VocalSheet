CREATE TABLE audio_jobs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  session_hash TEXT NOT NULL,
  delegate_hash TEXT NOT NULL,
  origin TEXT NOT NULL,
  source TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'transfer',
  phase TEXT NOT NULL DEFAULT 'upload',
  claim TEXT,
  provenance TEXT,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  accept_until INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  draft_until INTEGER,
  size INTEGER NOT NULL DEFAULT 0,
  hash TEXT,
  received INTEGER NOT NULL DEFAULT 0,
  last_hash TEXT,
  staging_key TEXT,
  storage_key TEXT,
  duration REAL,
  saved_asset TEXT,
  PRIMARY KEY(user_id,id),
  UNIQUE(id)
);
CREATE INDEX audio_jobs_session ON audio_jobs(session_hash);
CREATE UNIQUE INDEX audio_jobs_active_user ON audio_jobs(user_id)
WHERE state IN ('transfer','accepted','processing','delivery','receiving');
