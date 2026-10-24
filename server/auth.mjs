import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const parameters = { N: 2 ** 17, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };
let running = 0;
const waiters = [];
const token = () => randomBytes(32).toString('base64url');
export const hashToken = value => createHash('sha256').update(value).digest('hex');
export const publicUser = user => ({ id: user.id, email: user.email, name: user.name, role: user.role,
  active: Boolean(user.active), mustChangePassword: Boolean(user.must_change_password), createdAt: user.created_at, lastLogin: user.last_login });
export const fail = (status, code, message) => Object.assign(new Error(message), { status, code });

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 1024) {
    throw fail(400, 'PASSWORD_INVALID', 'Usa una password da 12 a 1024 caratteri.');
  }
}

async function key(password, salt, options) {
  if (running >= 2) {
    if (waiters.length >= 8) throw fail(429, 'AUTH_BUSY', 'Troppi tentativi. Riprova fra poco.');
    await new Promise(resolve => waiters.push(resolve));
  } else running++;
  try { return await derive(password, salt, 64, options); }
  finally { const next = waiters.shift(); if (next) next(); else running--; }
}

export async function hashPassword(password) {
  validatePassword(password);
  const salt = randomBytes(16).toString('hex');
  const hash = await key(password, salt, parameters);
  return ['scrypt', parameters.N, parameters.r, parameters.p, salt, hash.toString('hex')].join('$');
}

export async function verifyPassword(password, encoded) {
  if (typeof password !== 'string' || password.length > 1024) return false;
  const [, N, r, p, salt, hash] = (encoded || '').split('$');
  // Unknown emails perform the same expensive derivation as existing accounts.
  const result = await key(password, salt || '00000000000000000000000000000000', encoded
    ? { N: Number(N), r: Number(r), p: Number(p), maxmem: parameters.maxmem } : parameters);
  const expected = Buffer.from(hash || '00'.repeat(64), 'hex');
  return result.length === expected.length && timingSafeEqual(result, expected) && Boolean(encoded);
}

export function createUser(db, { email, name, passwordHash, role = 'user', mustChange = true }) {
  email = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || typeof name !== 'string' || !name.trim() || name.length > 100) {
    throw fail(400, 'USER_INVALID', 'Inserisci nome ed email validi.');
  }
  if (db.prepare('SELECT 1 FROM users WHERE email=?').get(email)) throw fail(409, 'EMAIL_EXISTS', 'Email già utilizzata.');
  const id = randomUUID();
  db.prepare('INSERT INTO users (id,email,name,role,password_hash,must_change_password,created_at) VALUES (?,?,?,?,?,?,?)')
    .run(id, email, name.trim(), role, passwordHash, Number(mustChange), new Date().toISOString());
  return db.prepare('SELECT * FROM users WHERE id=?').get(id);
}

export function issueSession(db, userId, res) {
  const value = token(); const csrf = token(); const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires_at<=? OR last_seen<?').run(now, now - 86400000);
  db.prepare('INSERT INTO sessions VALUES (?,?,?,?,?,?)').run(hashToken(value), userId, csrf, now, now, now + 7 * 86400000);
  res.setHeader('Set-Cookie', cookie(value));
  return csrf;
}

function cookie(value, expired = false) {
  return `vocalsheet_session=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${expired ? 0 : 7 * 86400}${process.env.VOCALSHEET_SECURE_COOKIE === '1' ? '; Secure' : ''}`;
}

export function clearCookie(res) { res.setHeader('Set-Cookie', cookie('', true)); }

export function sessionFor(db, req) {
  const value = /(?:^|;\s*)vocalsheet_session=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.headers.cookie || '')?.[1];
  if (!value) return null;
  const session = db.prepare(`SELECT sessions.*, users.* FROM sessions JOIN users ON users.id=sessions.user_id
    WHERE token_hash=?`).get(hashToken(value));
  if (!session) return null;
  if (!session.active || session.expires_at <= Date.now() || session.last_seen < Date.now() - 86400000) {
    db.prepare('DELETE FROM sessions WHERE token_hash=?').run(session.token_hash); return null;
  }
  db.prepare('UPDATE sessions SET last_seen=? WHERE token_hash=?').run(Date.now(), session.token_hash);
  return session;
}

export function checkOrigin(req, publicOrigin = '') {
  const protocol = process.env.VOCALSHEET_SECURE_COOKIE === '1' ? 'https' : 'http';
  const origin = publicOrigin || `${protocol}://${req.headers.host}`;
  if (req.headers.origin !== origin || req.headers['sec-fetch-site'] === 'cross-site') {
    throw fail(403, 'ORIGIN_INVALID', 'Origine della richiesta non consentita.');
  }
}

export function audit(db, actor, target, event) {
  db.prepare('INSERT INTO admin_events (actor_id,target_id,event,created_at) VALUES (?,?,?,?)').run(actor, target, event, new Date().toISOString());
}

export function loginLimiter() {
  const attempts = new Map();
  return (email, address) => {
    const now = Date.now();
    for (const [key, row] of attempts) if (row.until <= now) attempts.delete(key);
    for (const [key, limit] of [[`account:${hashToken(email)}`, 10], [`ip:${address}`, 30]]) {
      const row = attempts.get(key) || { count: 0, until: now + 15 * 60000 };
      if (++row.count > limit) throw fail(429, 'LOGIN_LIMIT', 'Troppi tentativi di accesso. Attendi 15 minuti.');
      attempts.set(key, row);
    }
    if (attempts.size > 10000) attempts.delete(attempts.keys().next().value);
  };
}
