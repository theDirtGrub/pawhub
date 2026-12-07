// POST /api/v1/sync: push the phone's pending changes and pull everything newer
// than its cursor, in one transaction. Records are stored as opaque JSON; only
// the envelope (id, petId, updatedAt, deleted) matters here. See SERVER_HANDOFF.md §5.
import { getMeta, setMeta, tx, type DB } from './db.ts';

export interface Change {
  collection: string;
  id: string;
  data: Record<string, unknown> & { updatedAt: string; petId?: string; deleted?: boolean };
}

export const PAGE = 500;
const NAME = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

export class BadRequest extends Error {}

export function parseSyncBody(body: unknown): { cursor: number; changes: Change[] } {
  if (!body || typeof body !== 'object') throw new BadRequest('body must be a JSON object');
  const b = body as { cursor?: unknown; changes?: unknown };
  const cursor = b.cursor === undefined ? 0 : Number(b.cursor);
  if (!Number.isInteger(cursor) || cursor < 0) throw new BadRequest('cursor must be a whole number');
  const raw = b.changes === undefined ? [] : b.changes;
  if (!Array.isArray(raw)) throw new BadRequest('changes must be an array');
  const changes = raw.map((c, i) => {
    const ch = c as Partial<Change>;
    if (!ch || typeof ch.collection !== 'string' || !NAME.test(ch.collection)) throw new BadRequest(`changes[${i}].collection is invalid`);
    if (typeof ch.id !== 'string' || !ID.test(ch.id)) throw new BadRequest(`changes[${i}].id is invalid`);
    if (!ch.data || typeof ch.data !== 'object' || Array.isArray(ch.data)) throw new BadRequest(`changes[${i}].data must be an object`);
    if (typeof ch.data.updatedAt !== 'string' || Number.isNaN(Date.parse(ch.data.updatedAt)))
      throw new BadRequest(`changes[${i}].data.updatedAt must be an ISO date`);
    return ch as Change;
  });
  return { cursor, changes };
}

interface Row {
  collection: string;
  id: string;
  data: string;
  updated_at: string;
  rev: number;
}

const out = (r: Row) => ({ collection: r.collection, id: r.id, data: JSON.parse(r.data), rev: r.rev });

/** Writes one record if it is at least as new as the stored copy. Reusable by background jobs (email ingestion later). */
export function putRecord(db: DB, c: Change, deviceId: string | null): boolean {
  const existing = db.prepare('SELECT updated_at FROM records WHERE collection = ? AND id = ?').get(c.collection, c.id) as
    | { updated_at: string }
    | undefined;
  if (existing && c.data.updatedAt < existing.updated_at) return false;
  const rev = Number(getMeta(db, 'rev') ?? '0') + 1;
  setMeta(db, 'rev', String(rev));
  const petId = c.collection === 'pets' ? c.id : typeof c.data.petId === 'string' ? c.data.petId : null;
  db.prepare(
    `INSERT INTO records (collection, id, pet_id, data, updated_at, deleted, rev, device_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(collection, id) DO UPDATE SET pet_id = excluded.pet_id, data = excluded.data,
       updated_at = excluded.updated_at, deleted = excluded.deleted, rev = excluded.rev, device_id = excluded.device_id`,
  ).run(c.collection, c.id, petId, JSON.stringify(c.data), c.data.updatedAt, c.data.deleted ? 1 : 0, rev, deviceId);
  return true;
}

export function runSync(db: DB, deviceId: string, cursor: number, changes: Change[]) {
  return tx(db, () => {
    const accepted: string[] = [];
    const rejected: string[] = [];
    const rejectedKeys: [string, string][] = [];
    for (const c of changes) {
      const key = `${c.collection}:${c.id}`;
      if (putRecord(db, c, deviceId)) accepted.push(key);
      else {
        rejected.push(key);
        rejectedKeys.push([c.collection, c.id]);
      }
    }

    const rows = db
      .prepare('SELECT collection, id, data, updated_at, rev FROM records WHERE rev > ? ORDER BY rev LIMIT ?')
      .all(cursor, PAGE + 1) as unknown as Row[];
    const hasMore = rows.length > PAGE;
    const page = rows.slice(0, PAGE);
    const nextCursor = page.length ? page[page.length - 1].rev : cursor;

    // The server copy of every rejected change goes back too, so the phone can replace its stale copy.
    const seen = new Set(page.map((r) => `${r.collection}:${r.id}`));
    const getOne = db.prepare('SELECT collection, id, data, updated_at, rev FROM records WHERE collection = ? AND id = ?');
    for (const [col, id] of rejectedKeys) {
      if (seen.has(`${col}:${id}`)) continue;
      const r = getOne.get(col, id) as unknown as Row | undefined;
      if (r) page.push(r);
    }

    return { cursor: nextCursor, hasMore, accepted, rejected, changes: page.map(out) };
  });
}

/** Every file id that a live (not deleted) record points at. */
export function referencedFileIds(db: DB): Set<string> {
  const ids = new Set<string>();
  const walk = (v: unknown, key = '') => {
    if (typeof v === 'string') {
      if (/fileid$/i.test(key)) ids.add(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  for (const r of db.prepare('SELECT data FROM records WHERE deleted = 0').iterate() as Iterable<{ data: string }>) walk(JSON.parse(r.data));
  return ids;
}
