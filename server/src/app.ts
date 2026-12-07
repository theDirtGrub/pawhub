// HTTP routes (plain node:http, no framework). Wire format: SERVER_HANDOFF.md.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { deviceForToken, rateLimiter, redeemPairingCode, type Device } from './auth.ts';
import { config, VERSION } from './config.ts';
import { getMeta, type DB } from './db.ts';
import { deleteFile, FILE_ID, getFile, sendFile, storeUpload, thumbnail, THUMB_WIDTHS, TooLarge, type Paths } from './files.ts';
import { log } from './log.ts';
import { PAIR_PAGE } from './pairing.ts';
import { BadRequest, parseSyncBody, runSync } from './sync.ts';

const JSON_LIMIT = 5 * 1024 * 1024;

class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown) {
  const s = JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(s), 'Cache-Control': 'no-store' });
  res.end(s);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  if (Number(req.headers['content-length'] ?? 0) > JSON_LIMIT) throw new HttpError(413, 'too_large', 'Request body is over 5 MB');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > JSON_LIMIT) throw new HttpError(413, 'too_large', 'Request body is over 5 MB');
    chunks.push(chunk);
  }
  if (!size) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'bad_json', 'Body is not valid JSON');
  }
}

function cors(req: IncomingMessage, res: ServerResponse) {
  const origin = req.headers.origin;
  if (!origin || !config.corsOrigins.length) return;
  if (!config.corsOrigins.includes('*') && !config.corsOrigins.includes(origin)) return;
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-File-Name, X-Pet-Id, Range');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Expose-Headers', 'ETag, Content-Range, Content-Length');
}

const clientIp = (req: IncomingMessage) => req.socket.remoteAddress ?? 'unknown';

export function createApp(db: DB, paths: Paths) {
  const pairLimit = rateLimiter(10, 15 * 60 * 1000);
  const serverId = getMeta(db, 'server_id')!;

  const auth = (req: IncomingMessage): Device => {
    const d = deviceForToken(db, req.headers.authorization);
    if (!d) throw new HttpError(401, 'unauthorized', 'Pair this device first');
    return d;
  };

  async function route(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? '/', 'http://x');
    const p = url.pathname.replace(/\/+$/, '') || '/';
    const m = req.method ?? 'GET';

    if (m === 'OPTIONS') return void res.writeHead(204).end();

    if (p === '/api/v1/health' && (m === 'GET' || m === 'HEAD')) return sendJson(res, 200, { ok: true, version: VERSION, serverId });

    if (p === '/pair' && m === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
      return void res.end(PAIR_PAGE);
    }

    if (p === '/' && m === 'GET') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      return void res.end(`pawhub server ${VERSION} is running.\npair a phone: docker compose exec pawhub pawhub-cli pair\n`);
    }

    if (p === '/api/v1/auth/pair' && m === 'POST') {
      if (!pairLimit(clientIp(req))) throw new HttpError(429, 'rate_limited', 'Too many tries. Wait 15 minutes.');
      const body = (await readJson(req)) as { code?: unknown; deviceName?: unknown };
      const r = typeof body.code === 'string' ? redeemPairingCode(db, body.code, typeof body.deviceName === 'string' ? body.deviceName : 'phone') : null;
      if (!r) throw new HttpError(401, 'invalid_code', 'That code is wrong or expired');
      log.info(`paired a new device: ${r.deviceId}`);
      return sendJson(res, 200, { token: r.token, deviceId: r.deviceId, serverId });
    }

    if (!p.startsWith('/api/v1/')) throw new HttpError(404, 'not_found', 'No such route');
    const device = auth(req);

    if (p === '/api/v1/me' && m === 'GET')
      return sendJson(res, 200, { deviceId: device.id, deviceName: device.name, householdName: config.householdName });

    if (p === '/api/v1/sync' && m === 'POST') {
      try {
        const { cursor, changes } = parseSyncBody(await readJson(req));
        return sendJson(res, 200, runSync(db, device.id, cursor, changes));
      } catch (e) {
        if (e instanceof BadRequest) throw new HttpError(400, 'bad_request', e.message);
        throw e;
      }
    }

    const fm = /^\/api\/v1\/files\/([^/]+)(\/thumb)?$/.exec(p);
    if (fm) {
      const id = decodeURIComponent(fm[1]);
      if (!FILE_ID.test(id)) throw new HttpError(400, 'bad_file_id', 'Invalid file id');

      if (fm[2]) {
        if (m !== 'GET' && m !== 'HEAD') throw new HttpError(405, 'method_not_allowed', 'Use GET');
        const w = THUMB_WIDTHS.includes(Number(url.searchParams.get('w'))) ? Number(url.searchParams.get('w')) : 400;
        const file = getFile(db, id);
        const thumb = file && (await thumbnail(paths, file, w));
        if (!file || !thumb) throw new HttpError(404, 'no_thumbnail', 'No thumbnail for this file');
        return sendFile(req, res, thumb, { mime: 'image/jpeg', etag: `"${file.sha256.slice(0, 32)}-${w}"`, head: m === 'HEAD' });
      }

      if (m === 'PUT') {
        try {
          return sendJson(res, 200, await storeUpload(db, paths, id, req, device.id));
        } catch (e) {
          if (e instanceof TooLarge) {
            res.setHeader('Connection', 'close');
            throw new HttpError(413, 'too_large', `Files can be up to ${config.maxUploadMb} MB`);
          }
          throw e;
        }
      }
      if (m === 'DELETE') {
        deleteFile(db, paths, id);
        return void res.writeHead(204).end();
      }
      if (m === 'GET' || m === 'HEAD') {
        const file = getFile(db, id);
        if (!file) throw new HttpError(404, 'not_found', 'File not found');
        return sendFile(req, res, paths.original(id), { mime: file.mime || 'application/octet-stream', etag: `"${file.sha256}"`, name: file.name, head: m === 'HEAD' });
      }
      throw new HttpError(405, 'method_not_allowed', 'Method not allowed');
    }

    throw new HttpError(404, 'not_found', 'No such route');
  }

  return createServer(async (req, res) => {
    const started = Date.now();
    cors(req, res);
    res.on('finish', () => {
      // No bodies, query strings or tokens in the log.
      log.info(`${req.method} ${(req.url ?? '').split('?')[0]} ${res.statusCode} ${Date.now() - started}ms`);
    });
    try {
      await route(req, res);
    } catch (e) {
      if (res.headersSent) return void res.destroy();
      if (e instanceof HttpError) return sendJson(res, e.status, { error: e.code, message: e.message });
      log.error('request failed', e);
      sendJson(res, 500, { error: 'server_error', message: 'Something went wrong on the server' });
    }
  });
}
