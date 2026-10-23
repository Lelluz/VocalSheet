UPDATE users SET revision=revision+1
WHERE EXISTS (
  SELECT 1 FROM songs WHERE songs.user_id=users.id
    AND (json_type(data, '$.bpm') IS NOT NULL OR json_type(data, '$.duration') IS NOT NULL)
);
UPDATE songs SET data = json_remove(data, '$.bpm', '$.duration')
WHERE json_type(data, '$.bpm') IS NOT NULL OR json_type(data, '$.duration') IS NOT NULL;
