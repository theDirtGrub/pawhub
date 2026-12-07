// Integration tests: start a real server on a random port with a temp data folder.
// Run: npm test
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

const dataDir = mkdtempSync(join(tmpdir(), 'pawhub-test-'));
process.env.DATA_DIR = dataDir;
process.env.LOG_LEVEL = 'error';
process.env.MAX_UPLOAD_MB = '1';

const { createApp } = await import('../src/app.ts');
const { issuePairingCode } = await import('../src/auth.ts');
const { getMeta, openDb, setMeta } = await import('../src/db.ts');
const { collectGarbage, filePaths } = await import('../src/files.ts');

const db = openDb(dataDir);
const paths = filePaths(dataDir);
const server = createApp(db, paths);
let base = '';

before(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.close();
  db.close();
  rmSync(dataDir, { recursive: true, force: true });
});

const api = (path: string, init: RequestInit & { token?: string } = {}) =>
  fetch(base + path, {
    ...init,
    headers: { ...(init.body && typeof init.body === 'string' ? { 'Content-Type': 'application/json' } : {}), ...(init.token ? { Authorization: `Bearer ${init.token}` } : {}), ...(init.headers as object) },
  });

async function pairDevice(name: string) {
  const { code } = issuePairingCode(db);
  const res = await api('/api/v1/auth/pair', { method: 'POST', body: JSON.stringify({ code: code.toLowerCase().replace(/^(.{4})/, '$1-'), deviceName: name }) });
  assert.equal(res.status, 200);
  return (await res.json()) as { token: string; deviceId: string; serverId: string };
}

const rec = (id: string, updatedAt: string, extra: Record<string, unknown> = {}) => ({ id, petId: 'p1', updatedAt, ...extra });
const sync = async (token: string, cursor: number, changes: unknown[] = []) => {
  const res = await api('/api/v1/sync', { method: 'POST', token, body: JSON.stringify({ cursor, changes }) });
  assert.equal(res.status, 200);
  return res.json() as Promise<{ cursor: number; hasMore: boolean; accepted: string[]; rejected: string[]; changes: { collection: string; id: string; data: Record<string, unknown>; rev: number }[] }>;
};

let A = '';
let B = '';

describe('pairing', () => {
  it('health needs no token', async () => {
    const res = await api('/api/v1/health');
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(body.serverId);
  });

  it('pairs two devices; a code works once', async () => {
    const { code } = issuePairingCode(db);
    const ok = await api('/api/v1/auth/pair', { method: 'POST', body: JSON.stringify({ code, deviceName: 'phone a' }) });
    assert.equal(ok.status, 200);
    A = (await ok.json()).token;
    const again = await api('/api/v1/auth/pair', { method: 'POST', body: JSON.stringify({ code, deviceName: 'x' }) });
    assert.equal(again.status, 401);
    assert.equal((await again.json()).error, 'invalid_code');
    B = (await pairDevice('phone b')).token;
  });

  it('rejects an expired code', async () => {
    const { code } = issuePairingCode(db);
    setMeta(db, 'pair_code_expires', new Date(Date.now() - 1000).toISOString());
    const res = await api('/api/v1/auth/pair', { method: 'POST', body: JSON.stringify({ code }) });
    assert.equal(res.status, 401);
  });

  it('returns 401 on every protected route without a token', async () => {
    for (const [m, p] of [
      ['GET', '/api/v1/me'],
      ['POST', '/api/v1/sync'],
      ['PUT', '/api/v1/files/abc'],
      ['HEAD', '/api/v1/files/abc'],
      ['GET', '/api/v1/files/abc'],
      ['GET', '/api/v1/files/abc/thumb'],
      ['DELETE', '/api/v1/files/abc'],
    ]) {
      const res = await api(p, { method: m, token: 'nope' });
      assert.equal(res.status, 401, `${m} ${p}`);
    }
  });

  it('me', async () => {
    const res = await api('/api/v1/me', { token: A });
    assert.equal((await res.json()).deviceName, 'phone a');
  });
});

describe('sync', () => {
  it('round-trips, applies last-write-wins, and spreads tombstones', async () => {
    const r1 = await sync(A, 0, [
      { collection: 'pets', id: 'p1', data: { id: 'p1', updatedAt: '2026-12-01T10:00:00.000Z', name: 'rex' } },
      { collection: 'toys', id: 't1', data: rec('t1', '2026-12-01T10:00:00.000Z') },
      { collection: 'someday_feature', id: 'u1', data: rec('u1', '2026-12-01T10:00:00.000Z', { x: 1 }) },
    ]);
    assert.equal(r1.accepted.length, 3);

    const r2 = await sync(B, 0);
    assert.deepEqual(r2.changes.map((c) => c.id).sort(), ['p1', 't1', 'u1']);
    assert.equal(r2.changes.find((c) => c.id === 'u1')!.data.x, 1); // unknown collections are kept

    // B edits newer, then A pushes an older edit: rejected, and A gets the server copy back.
    await sync(B, r2.cursor, [{ collection: 'toys', id: 't1', data: rec('t1', '2026-12-02T10:00:00.000Z', { name: 'new' }) }]);
    const r3 = await sync(A, 9999, [{ collection: 'toys', id: 't1', data: rec('t1', '2026-12-01T12:00:00.000Z', { name: 'old' }) }]);
    assert.deepEqual(r3.rejected, ['toys:t1']);
    assert.equal(r3.changes.find((c) => c.id === 't1')!.data.name, 'new');

    // Tombstone
    const del = await sync(A, 0, [{ collection: 'toys', id: 't1', data: rec('t1', '2026-12-03T10:00:00.000Z', { deleted: true }) }]);
    const r4 = await sync(B, r2.cursor);
    assert.equal(r4.changes.find((c) => c.id === 't1')!.data.deleted, true);
    assert.deepEqual(del.accepted, ["toys:t1"]);
  });

  it('pages past 500 changes', async () => {
    let cursor = Number(getMeta(db, 'rev'));
    const changes = Array.from({ length: 600 }, (_, i) => ({ collection: 'sessions', id: `s${i}`, data: rec(`s${i}`, '2026-12-05T00:00:00.000Z') }));
    await sync(A, cursor, changes.slice(0, 200));
    await sync(A, cursor, changes.slice(200, 400));
    await sync(A, cursor, changes.slice(400));
    const first = await sync(B, cursor);
    assert.equal(first.hasMore, true);
    assert.equal(first.changes.length, 500);
    const second = await sync(B, first.cursor);
    assert.equal(second.hasMore, false);
    assert.equal(first.changes.length + second.changes.length, 600);
    cursor = second.cursor;
    const empty = await sync(B, cursor);
    assert.equal(empty.changes.length, 0);
    assert.equal(empty.cursor, cursor);
  });

  it('rejects bad input with 400 and huge bodies with 413', async () => {
    const bad = await api('/api/v1/sync', { method: 'POST', token: A, body: JSON.stringify({ cursor: 0, changes: [{ collection: 'pets', id: 'x', data: {} }] }) });
    assert.equal(bad.status, 400);
    const big = await api('/api/v1/sync', { method: 'POST', token: A, body: JSON.stringify({ cursor: 0, pad: 'x'.repeat(6 * 1024 * 1024) }) });
    assert.equal(big.status, 413);
  });
});

describe('files', () => {
  // 2x2 red PNG
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGP4z8DAwMDAwMAAAA0AAf8l5kzWAAAAAElFTkSuQmCC', 'base64');
  const put = (id: string, body: Buffer, mime = 'image/png') =>
    api(`/api/v1/files/${id}`, { method: 'PUT', token: A, body: new Uint8Array(body), headers: { 'Content-Type': mime, 'X-File-Name': encodeURIComponent('rex at the park.png'), 'X-Pet-Id': 'p1' } });

  it('uploads idempotently, HEAD, GET with Range', async () => {
    const r = await put('f1', png);
    assert.equal(r.status, 200);
    const meta = await r.json();
    assert.equal(meta.size, png.length);
    assert.equal((await put('f1', png)).status, 200);

    assert.equal((await api('/api/v1/files/f1', { method: 'HEAD', token: A })).status, 200);
    assert.equal((await api('/api/v1/files/zz', { method: 'HEAD', token: A })).status, 404);

    const full = await api('/api/v1/files/f1', { token: B });
    assert.equal(full.headers.get('etag'), `"${meta.sha256}"`);
    assert.match(full.headers.get('content-disposition')!, /rex at the park/);
    assert.deepEqual(Buffer.from(await full.arrayBuffer()), png);

    const part = await api('/api/v1/files/f1', { token: B, headers: { Range: 'bytes=0-9' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), `bytes 0-9/${png.length}`);
    assert.equal((await part.arrayBuffer()).byteLength, 10);

    const bad = await api('/api/v1/files/f1', { token: B, headers: { Range: `bytes=${png.length + 5}-` } });
    assert.equal(bad.status, 416);
  });

  it('makes thumbnails for images and 404s for others', async () => {
    const t = await api('/api/v1/files/f1/thumb?w=200', { token: A });
    assert.equal(t.status, 200);
    assert.equal(t.headers.get('content-type'), 'image/jpeg');
    await put('doc1', Buffer.from('%PDF-1.4 fake'), 'application/pdf');
    assert.equal((await api('/api/v1/files/doc1/thumb', { token: A })).status, 404);
  });

  it('refuses uploads over MAX_UPLOAD_MB', async () => {
    const res = await put('huge', Buffer.alloc(2 * 1024 * 1024), 'application/octet-stream').catch(() => null);
    // The server may close the connection mid-upload; either way nothing is stored.
    if (res) assert.equal(res.status, 413);
    assert.equal((await api('/api/v1/files/huge', { method: 'HEAD', token: A })).status, 404);
  });

  it('cleanup removes only old, unreferenced files', async () => {
    await put('orphan', png);
    await sync(A, 0, [{ collection: 'photos', id: 'ph1', data: rec('ph1', '2026-12-06T00:00:00.000Z', { fileId: 'f1' }) }]);
    const old = new Date(Date.now() - 8 * 86400_000).toISOString();
    db.prepare('UPDATE files SET created_at = ?').run(old);
    collectGarbage(db, paths);
    assert.equal((await api('/api/v1/files/f1', { method: 'HEAD', token: A })).status, 200);
    assert.equal((await api('/api/v1/files/orphan', { method: 'HEAD', token: A })).status, 404);
  });
});
