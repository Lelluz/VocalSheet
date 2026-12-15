import { isDeepStrictEqual } from 'node:util';
import { isStoredSong, localSong, songIdMap } from '../src/model.js';

export function migrateSongs(db, sql, verifyWorkspace) {
  const invalidSelection = db.prepare(`SELECT 1 FROM user_settings AS prefs
    WHERE (json_extract(data,'$.selectedSongId') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM songs WHERE user_id=prefs.user_id AND id=json_extract(prefs.data,'$.selectedSongId')
    )) OR (json_extract(data,'$.activeSetId') IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM setlists WHERE user_id=prefs.user_id AND id=json_extract(prefs.data,'$.activeSetId')
    )) LIMIT 1`);
  if (invalidSelection.get()) throw new Error('Selezione dello studio incoerente.');
  db.exec(`PRAGMA defer_foreign_keys = ON;
    CREATE TEMP TABLE song_changes (
      user_id TEXT NOT NULL, old_id TEXT NOT NULL, new_id TEXT NOT NULL,
      PRIMARY KEY(user_id,old_id), UNIQUE(user_id,new_id)
    ) WITHOUT ROWID`);
  const songs = db.prepare('SELECT id,data FROM songs WHERE user_id=? ORDER BY rowid');
  const sources = db.prepare("SELECT DISTINCT json_extract(source,'$.songId') AS id FROM audio_jobs WHERE user_id=?");
  const remember = db.prepare('INSERT INTO temp.song_changes VALUES (?,?,?)');
  const update = db.prepare('UPDATE songs SET id=?,data=? WHERE user_id=? AND id=?');
  for (const { id: owner } of db.prepare('SELECT id FROM users').all()) {
    const library = songs.all(owner).map(row => {
      const song = JSON.parse(row.data);
      if (song?.id !== row.id) throw new Error('Identificativo del brano incoerente.');
      return song;
    });
    const jobs = sources.all(owner).map(row => row.id);
    if (jobs.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id))) throw new Error('Sorgente audio non valida.');
    const changes = songIdMap(library, jobs);
    for (const previous of library) {
      const { cover, audio, ...song } = localSong(previous);
      song.id = changes.get(previous.id) ?? previous.id;
      if (!isStoredSong(song)) throw new Error('Brano non valido durante la conversione.');
      if (isDeepStrictEqual(previous, song)) continue;
      changes.set(previous.id, song.id);
      update.run(song.id, JSON.stringify(song), owner, previous.id);
    }
    for (const [from, to] of changes) remember.run(owner, from, to);
  }
  db.exec(sql);
  for (const { user_id } of db.prepare('SELECT DISTINCT user_id FROM temp.song_changes').all()) verifyWorkspace(user_id);
  db.exec('DROP TABLE temp.song_changes');
  if (invalidSelection.get() || db.pragma('foreign_key_check').length || db.pragma('integrity_check', { simple: true }) !== 'ok') {
    throw new Error('Integrità del database non confermata dopo la conversione.');
  }
}
