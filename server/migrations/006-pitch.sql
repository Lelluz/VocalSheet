ALTER TABLE setlist_items ADD COLUMN pitch_semitones INTEGER NOT NULL DEFAULT 0
  CHECK(typeof(pitch_semitones) = 'integer' AND pitch_semitones BETWEEN -12 AND 12);
