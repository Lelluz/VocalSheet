-- Applied by openDatabase only to tables missing the generated column in early 010.
-- VIRTUAL works with ALTER TABLE and keeps existing rows and triggers intact.
ALTER TABLE __karaoke_table__
  ADD COLUMN bytes INTEGER GENERATED ALWAYS AS (length(CAST(data AS BLOB))) VIRTUAL;
