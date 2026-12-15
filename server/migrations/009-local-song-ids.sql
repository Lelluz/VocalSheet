-- The runner has updated songs in place with deferred foreign keys.
-- Only changed IDs and rows requiring field cleanup are in the map.
UPDATE setlist_items AS item SET song_id = m.new_id
FROM temp.song_changes AS m
WHERE item.user_id = m.user_id AND item.song_id = m.old_id AND m.old_id <> m.new_id;

UPDATE song_audio AS link SET song_id = m.new_id
FROM temp.song_changes AS m
WHERE link.user_id = m.user_id AND link.song_id = m.old_id AND m.old_id <> m.new_id;

UPDATE user_settings AS prefs SET data = json_set(prefs.data, '$.selectedSongId', m.new_id)
FROM temp.song_changes AS m
WHERE prefs.user_id = m.user_id AND json_extract(prefs.data, '$.selectedSongId') = m.old_id AND m.old_id <> m.new_id;

UPDATE audio_jobs AS job SET source = json_set(job.source, '$.songId', m.new_id)
FROM temp.song_changes AS m
WHERE job.user_id = m.user_id AND json_extract(job.source, '$.songId') = m.old_id AND m.old_id <> m.new_id;

UPDATE users SET revision = revision + 1 WHERE id IN (SELECT user_id FROM temp.song_changes);
