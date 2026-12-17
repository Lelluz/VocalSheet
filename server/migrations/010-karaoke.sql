-- Counters survive deletion of the timing. A restore or recreation gets a fresh generation.
CREATE TABLE karaoke_state (
  user_id TEXT NOT NULL, song_id TEXT NOT NULL,
  generation TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
  text_revision INTEGER NOT NULL DEFAULT 1,
  revision INTEGER NOT NULL DEFAULT 0,
  map_revision INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id,song_id),
  FOREIGN KEY(user_id,song_id) REFERENCES songs(user_id,id) ON DELETE CASCADE ON UPDATE CASCADE
) WITHOUT ROWID;
INSERT INTO karaoke_state(user_id,song_id) SELECT user_id,id FROM songs;
CREATE TRIGGER karaoke_song_insert AFTER INSERT ON songs BEGIN
  INSERT INTO karaoke_state(user_id,song_id) VALUES (NEW.user_id,NEW.id);
END;

-- The recording is historical. Its ID must never pin an audio asset.
CREATE TABLE karaoke_documents (
  user_id TEXT NOT NULL, song_id TEXT NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data)),
  original_hash TEXT GENERATED ALWAYS AS (json_extract(data,'$.recording.hash')) STORED,
  bytes INTEGER GENERATED ALWAYS AS (length(CAST(data AS BLOB))) STORED,
  coverage TEXT NOT NULL CHECK(coverage IN ('complete','partial')),
  PRIMARY KEY(user_id,song_id),
  FOREIGN KEY(user_id,song_id) REFERENCES karaoke_state(user_id,song_id) ON DELETE CASCADE ON UPDATE CASCADE
) WITHOUT ROWID;

CREATE TABLE karaoke_maps (
  user_id TEXT NOT NULL, song_id TEXT NOT NULL,
  data TEXT NOT NULL CHECK(json_valid(data)),
  status TEXT GENERATED ALWAYS AS (json_extract(data,'$.status')) STORED,
  bytes INTEGER GENERATED ALWAYS AS (length(CAST(data AS BLOB))) STORED,
  PRIMARY KEY(user_id,song_id),
  FOREIGN KEY(user_id,song_id) REFERENCES karaoke_documents(user_id,song_id) ON DELETE CASCADE ON UPDATE CASCADE
) WITHOUT ROWID;

-- All upload, download and generated-audio commits use song_audio.
CREATE TRIGGER karaoke_remove_base AFTER DELETE ON song_audio WHEN OLD.role='instrumental' BEGIN
  DELETE FROM karaoke_maps WHERE user_id=OLD.user_id AND song_id=OLD.song_id;
END;
CREATE TRIGGER karaoke_replace_base AFTER UPDATE OF asset_id ON song_audio WHEN NEW.role='instrumental' BEGIN
  DELETE FROM karaoke_maps WHERE user_id=NEW.user_id AND song_id=NEW.song_id
    AND json_extract(data,'$.baseHash') IS NOT (SELECT hash FROM audio_assets WHERE user_id=NEW.user_id AND id=NEW.asset_id);
END;
CREATE TRIGGER karaoke_map_deleted AFTER DELETE ON karaoke_maps BEGIN
  UPDATE karaoke_state SET map_revision=map_revision+1 WHERE user_id=OLD.user_id AND song_id=OLD.song_id;
END;

-- Any caller updating lyrics must first remove the document after confirmation.
CREATE TRIGGER karaoke_text_change AFTER UPDATE OF data ON songs
WHEN json_extract(OLD.data,'$.lyrics') IS NOT json_extract(NEW.data,'$.lyrics') BEGIN
  SELECT RAISE(ABORT,'timing confirmation required') WHERE EXISTS (
    SELECT 1 FROM karaoke_documents WHERE user_id=NEW.user_id AND song_id=NEW.id
  );
  UPDATE karaoke_state SET text_revision=text_revision+1 WHERE user_id=NEW.user_id AND song_id=NEW.id;
END;
