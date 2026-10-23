import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, resolve, relative, isAbsolute, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { openDatabase, databasePath } from './db.mjs';
import { createUser, hashPassword, audit } from './auth.mjs';
import { createPrompter } from './terminal.mjs';
import { createAudioStorage } from './audio-storage.mjs';
import { snapshotInstallation, restoreInstallationMedia } from './media-snapshots.mjs';

const [command, argument] = process.argv.slice(2);
const project = fileURLToPath(new URL('..', import.meta.url));
function outsideProject(filename) {
  const result = resolve(filename); const path = relative(project, result);
  if (!path || !(path === '..' || path.startsWith('..' + sep) || isAbsolute(path))) throw new Error('Salva gli snapshot fuori dal repository.');
  return result;
}

async function credentials(callback) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Usa un terminale interattivo: la password non può essere passata negli argomenti o tramite pipe.');
  const readline = createPrompter({ input: process.stdin, output: process.stdout });
  try {
    const email = (await readline.question('Email amministratore: ')).trim().toLowerCase();
    const name = command === 'admin:init' ? await readline.question('Nome: ') : null;
    const password = await readline.question('Password (12–1024 caratteri, input nascosto): ', { hidden: true });
    const confirmation = await readline.question('Ripeti password (input nascosto): ', { hidden: true });
    if (password !== confirmation) throw new Error('Le password non coincidono.');
    return await callback({ email, name, passwordHash: await hashPassword(password) });
  } finally { readline.close(); }
}

let db;
try {
  if (command === 'db:restore') {
    if (!argument) throw new Error('Uso: npm run db:restore -- PERCORSO_SNAPSHOT');
    const source = outsideProject(argument); const target = databasePath();
    if (existsSync(target) || existsSync(target + '-wal') || existsSync(target + '-shm')) throw new Error('Ferma tutti i server e sposta il database corrente con i suoi file WAL/SHM prima del ripristino.');
    db = new Database(source, { readonly: true, fileMustExist: true });
    if (db.pragma('integrity_check', { simple: true }) !== 'ok' || !db.prepare("SELECT 1 FROM sqlite_master WHERE name='schema_migrations'").get()) throw new Error('Snapshot SQLite VocalSheet non valido.');
    mkdirSync(dirname(target), { recursive: true });
    const staging = target + '.restore';
    if (existsSync(staging)) throw new Error('Esiste già un file temporaneo di ripristino. Verificalo prima di continuare.');
    const undoMedia = await restoreInstallationMedia(db, source, createAudioStorage());
    try {
      await db.backup(staging);
      const restored = new Database(staging);
      try {
        if (restored.prepare("SELECT 1 FROM sqlite_master WHERE name='audio_jobs'").get()) restored.prepare("UPDATE audio_jobs SET state='interrupted',delegate_hash='',storage_key=NULL,staging_key=NULL,size=0,updated=?").run(Date.now());
      } finally { restored.close(); }
      renameSync(staging, target);
    } catch (error) { rmSync(staging, { force: true }); undoMedia(); throw error; }
    console.log('Database e audio ripristinati. Puoi riavviare il server.');
  } else {
    db = openDatabase();
    if (command === 'db:backup') {
      if (!argument) throw new Error('Uso: npm run db:backup -- PERCORSO_SNAPSHOT');
      const destination = outsideProject(argument);
      if (existsSync(destination)) throw new Error('Il file di destinazione esiste già.');
      mkdirSync(dirname(destination), { recursive: true });
      await snapshotInstallation(db, createAudioStorage(), destination);
      console.log('Snapshot completo: SQLite e, se presenti, audio nella directory .media accanto al file. Conserva insieme entrambi. Su Windows proteggi la cartella con le autorizzazioni del tuo account.');
    } else if (command === 'admin:init' || command === 'admin:recover') {
      if (command === 'admin:init' && db.prepare("SELECT 1 FROM users WHERE role='admin'").get()) throw new Error('Esiste già un amministratore. Usa admin:recover.');
      await credentials(values => db.transaction(() => {
        if (command === 'admin:init') {
          if (db.prepare("SELECT 1 FROM users WHERE role='admin'").get()) throw new Error('Esiste già un amministratore.');
          const user = createUser(db, { ...values, role: 'admin', mustChange: false }); audit(db, user.id, user.id, 'bootstrap');
        } else {
          const user = db.prepare("SELECT id FROM users WHERE email=? AND role='admin'").get(values.email);
          if (!user) throw new Error('Amministratore non trovato.');
          db.prepare('UPDATE users SET password_hash=?,active=1,must_change_password=0 WHERE id=?').run(values.passwordHash, user.id);
          db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id); audit(db, user.id, user.id, 'local-recovery');
        }
      })());
      console.log('Accesso amministrativo configurato.');
    } else throw new Error('Comando non riconosciuto.');
  }
} catch (error) { console.error(error.message); process.exitCode = 1; }
finally { db?.close(); }
