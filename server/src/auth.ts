// Device pairing and bearer tokens.
// A pairing code is 8 characters, valid 15 minutes, used once. Only hashes of
// codes and tokens are stored.
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { deleteMeta, getMeta, newId, setMeta, tx, type DB } from './db.ts';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I
const CODE_TTL_MS = 15 * 60 * 1000;

export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const normalizeCode = (c: string) => c.replace(/[\s-]/g, '').toUpperCase();

export function issuePairingCode(db: DB): { code: string; expiresAt: Date } {
  let code = '';
  for (let i = 0; i < 8; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  const expiresAt = new Date(Date.now() + CODE_TTL_MS);
  setMeta(db, 'pair_code_hash', sha256(code));
  setMeta(db, 'pair_code_expires', expiresAt.toISOString());
  return { code, expiresAt };
}

export const deviceCount = (db: DB) =>
  (db.prepare('SELECT COUNT(*) AS n FROM devices WHERE revoked_at IS NULL').get() as { n: number }).n;

/** Uses the pairing code (once) and creates a device. Returns null if the code is wrong or expired. */
export function redeemPairingCode(db: DB, code: string, deviceName: string) {
  return tx(db, () => {
    const hash = getMeta(db, 'pair_code_hash');
    const expires = getMeta(db, 'pair_code_expires');
    if (!hash || !expires || Date.parse(expires) < Date.now()) return null;
    const given = Buffer.from(sha256(normalizeCode(code)));
    if (!timingSafeEqual(given, Buffer.from(hash))) return null;
    deleteMeta(db, 'pair_code_hash');
    deleteMeta(db, 'pair_code_expires');
    const token = randomBytes(32).toString('base64url');
    const deviceId = newId();
    const name = (deviceName || 'phone').slice(0, 80);
    db.prepare('INSERT INTO devices (id, user_id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)').run(
      deviceId,
      'owner',
      name,
      sha256(token),
      new Date().toISOString(),
    );
    return { token, deviceId };
  });
}

export interface Device {
  id: string;
  name: string;
}

export function deviceForToken(db: DB, header: string | undefined): Device | null {
  const m = header?.match(/^Bearer\s+(\S+)$/i);
  if (!m) return null;
  const row = db.prepare('SELECT id, name, last_seen_at FROM devices WHERE token_hash = ? AND revoked_at IS NULL').get(sha256(m[1])) as
    | { id: string; name: string; last_seen_at: string | null }
    | undefined;
  if (!row) return null;
  // Update "last seen" at most once a minute; the phone syncs often.
  const now = Date.now();
  if (!row.last_seen_at || now - Date.parse(row.last_seen_at) > 60_000)
    db.prepare('UPDATE devices SET last_seen_at = ? WHERE id = ?').run(new Date(now).toISOString(), row.id);
  return { id: row.id, name: row.name };
}

export function listDevices(db: DB) {
  return db.prepare('SELECT id, name, created_at, last_seen_at, revoked_at FROM devices ORDER BY created_at').all() as {
    id: string;
    name: string;
    created_at: string;
    last_seen_at: string | null;
    revoked_at: string | null;
  }[];
}

export function revokeDevice(db: DB, id: string) {
  return db.prepare('UPDATE devices SET revoked_at = ? WHERE id = ? AND revoked_at IS NULL').run(new Date().toISOString(), id).changes > 0;
}

/** Simple in-memory limiter: max attempts per window per key (IP). */
export function rateLimiter(max: number, windowMs: number) {
  const hits = new Map<string, number[]>();
  return (key: string) => {
    const now = Date.now();
    const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (list.length >= max) {
      hits.set(key, list);
      return false;
    }
    list.push(now);
    hits.set(key, list);
    return true;
  };
}
