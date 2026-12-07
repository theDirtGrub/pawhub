// File storage: originals at <DATA_DIR>/files/<first 2 chars>/<fileId>,
// thumbnails cached at <DATA_DIR>/thumbs/<first 2 chars>/<fileId>-<w>.jpg.
import { createHash, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { rename, rm, unlink } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { config } from './config.ts';
import type { DB } from './db.ts';
import { referencedFileIds } from './sync.ts';

export const FILE_ID = /^[A-Za-z0-9_-]{1,64}$/;
export const THUMB_WIDTHS = [200, 400, 800];

export interface FileRow {
  id: string;
  pet_id: string | null;
  name: string | null;
  mime: string | null;
  size: number;
  sha256: string;
  created_at: string;
}

export function filePaths(dataDir: string) {
  const files = join(dataDir, 'files');
  const thumbs = join(dataDir, 'thumbs');
  const tmp = join(dataDir, 'tmp');
  for (const d of [files, thumbs, tmp]) mkdirSync(d, { recursive: true });
  return {
    tmp,
    original: (id: string) => join(files, id.slice(0, 2), id),
    thumb: (id: string, w: number) => join(thumbs, id.slice(0, 2), `${id}-${w}.jpg`),
    thumbDir: (id: string) => join(thumbs, id.slice(0, 2)),
  };
}
export type Paths = ReturnType<typeof filePaths>;

export const getFile = (db: DB, id: string) => db.prepare('SELECT * FROM files WHERE id = ?').get(id) as unknown as FileRow | undefined;

export class TooLarge extends Error {}

/** Streams the request body to a temp file, then moves it into place, so a cut-off upload never looks complete. */
export async function storeUpload(db: DB, paths: Paths, id: string, req: IncomingMessage, deviceId: string) {
  const limit = config.maxUploadMb * 1024 * 1024;
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > limit) throw new TooLarge();

  const tmp = join(paths.tmp, `${id}.${randomBytes(4).toString('hex')}.part`);
  const hash = createHash('sha256');
  let size = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      size += chunk.length;
      if (size > limit) return cb(new TooLarge());
      hash.update(chunk);
      cb(null, chunk);
    },
  });
  try {
    await pipeline(req, counter, createWriteStream(tmp));
  } catch (e) {
    await rm(tmp, { force: true });
    throw e;
  }
  const sha = hash.digest('hex');
  const mime = String(req.headers['content-type'] || 'application/octet-stream').split(';')[0].trim();
  let name: string | null = null;
  try {
    name = req.headers['x-file-name'] ? decodeURIComponent(String(req.headers['x-file-name'])).slice(0, 255) : null;
  } catch {
    name = String(req.headers['x-file-name']).slice(0, 255);
  }
  const petId = req.headers['x-pet-id'] ? String(req.headers['x-pet-id']).slice(0, 64) : null;

  const existing = getFile(db, id);
  if (existing && existing.sha256 === sha && existsSync(paths.original(id))) {
    await rm(tmp, { force: true }); // same bytes again: nothing to do
  } else {
    mkdirSync(join(paths.original(id), '..'), { recursive: true });
    await rename(tmp, paths.original(id));
    removeThumbs(paths, id); // new bytes, old thumbnails are stale
    db.prepare(
      `INSERT INTO files (id, pet_id, name, mime, size, sha256, created_at, device_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET pet_id = excluded.pet_id, name = excluded.name, mime = excluded.mime,
         size = excluded.size, sha256 = excluded.sha256, device_id = excluded.device_id`,
    ).run(id, petId, name, mime, size, sha, new Date().toISOString(), deviceId);
  }
  return { fileId: id, size, sha256: sha, mime };
}

function removeThumbs(paths: Paths, id: string) {
  for (const w of THUMB_WIDTHS) rmSync(paths.thumb(id, w), { force: true });
}

export function deleteFile(db: DB, paths: Paths, id: string) {
  rmSync(paths.original(id), { force: true });
  removeThumbs(paths, id);
  return db.prepare('DELETE FROM files WHERE id = ?').run(id).changes > 0;
}

const CACHE = 'private, max-age=31536000, immutable';

/** Sends a stored file with Range, ETag and caching support. */
export function sendFile(req: IncomingMessage, res: ServerResponse, path: string, opts: { mime: string; etag: string; name?: string | null; head?: boolean }) {
  const { size } = statSync(path);
  const headers: Record<string, string | number> = {
    'Content-Type': opts.mime,
    ETag: opts.etag,
    'Cache-Control': CACHE,
    'Accept-Ranges': 'bytes',
  };
  if (opts.name) headers['Content-Disposition'] = `inline; filename="${opts.name.replace(/["\\\r\n]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(opts.name)}`;
  if (req.headers['if-none-match'] === opts.etag) {
    res.writeHead(304, headers).end();
    return;
  }

  let start = 0;
  let end = size - 1;
  let status = 200;
  const range = req.headers.range;
  if (range && size > 0) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
    if (!m || (m[1] === '' && m[2] === '')) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    if (m[1] === '') start = Math.max(0, size - Number(m[2])); // suffix range: last N bytes
    else {
      start = Number(m[1]);
      end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
    }
    if (start > end || start >= size) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = size === 0 ? 0 : end - start + 1;
  res.writeHead(status, headers);
  if (opts.head || size === 0) {
    res.end();
    return;
  }
  createReadStream(path, { start, end }).pipe(res);
}

/** Makes (once) and returns the path of a JPEG thumbnail, or null if the file isn't an image sharp can read. */
export async function thumbnail(paths: Paths, file: FileRow, w: number): Promise<string | null> {
  if (!file.mime?.startsWith('image/')) return null;
  const out = paths.thumb(file.id, w);
  if (existsSync(out)) return out;
  const { default: sharp } = await import('sharp');
  mkdirSync(paths.thumbDir(file.id), { recursive: true });
  const tmp = `${out}.${randomBytes(4).toString('hex')}.part`;
  try {
    await sharp(paths.original(file.id), { failOn: 'none' })
      .rotate() // respect EXIF orientation
      .resize({ width: w, height: w, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80, mozjpeg: true })
      .toFile(tmp);
    await rename(tmp, out);
    return out;
  } catch {
    await unlink(tmp).catch(() => {});
    return null; // e.g. HEIC without a decoder: the app shows an icon instead
  }
}

/**
 * Deletes files that no live record points at and that are older than the grace
 * period (files can arrive before the record that uses them). Also clears stale temp files.
 */
export function collectGarbage(db: DB, paths: Paths, graceDays = 7) {
  const cutoff = new Date(Date.now() - graceDays * 86400_000).toISOString();
  const used = referencedFileIds(db);
  const old = db.prepare('SELECT id FROM files WHERE created_at < ?').all(cutoff) as { id: string }[];
  let removed = 0;
  for (const { id } of old) {
    if (used.has(id)) continue;
    deleteFile(db, paths, id);
    removed++;
  }
  const dayAgo = Date.now() - 86400_000;
  for (const f of readdirSync(paths.tmp)) {
    const p = join(paths.tmp, f);
    if (statSync(p).mtimeMs < dayAgo) rmSync(p, { force: true });
  }
  return removed;
}
