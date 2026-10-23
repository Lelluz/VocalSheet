ALTER TABLE setlists ADD COLUMN layout TEXT NOT NULL DEFAULT '{"fontSize":17,"columns":1,"font":"sans","showNotes":true}' CHECK(json_valid(layout));
ALTER TABLE setlist_items ADD COLUMN live_notes TEXT NOT NULL DEFAULT '' CHECK(length(live_notes) <= 4000);

UPDATE setlists SET layout = json_object(
  'fontSize', COALESCE((SELECT json_extract(data, '$.settings.fontSize') FROM user_settings WHERE user_id=setlists.user_id), 17),
  'columns', COALESCE((SELECT json_extract(data, '$.settings.columns') FROM user_settings WHERE user_id=setlists.user_id), 1),
  'font', COALESCE((SELECT json_extract(data, '$.settings.font') FROM user_settings WHERE user_id=setlists.user_id), 'sans'),
  'showNotes', json(CASE WHEN (SELECT json_extract(data, '$.settings.showNotes') FROM user_settings WHERE user_id=setlists.user_id)=0 THEN 'false' ELSE 'true' END)
);
UPDATE setlist_items SET live_notes = COALESCE((SELECT json_extract(data, '$.notes') FROM songs WHERE user_id=setlist_items.user_id AND id=setlist_items.song_id), '');
UPDATE songs SET data = json_remove(data, '$.key', '$.notes');
UPDATE user_settings SET data = json_remove(data, '$.settings.fontSize', '$.settings.columns', '$.settings.font', '$.settings.showNotes');
UPDATE users SET revision=revision+1;
