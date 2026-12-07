// Server entry point.
import { createApp } from './app.ts';
import { deviceCount, issuePairingCode } from './auth.ts';
import { config, VERSION } from './config.ts';
import { openDb } from './db.ts';
import { collectGarbage, filePaths } from './files.ts';
import { log } from './log.ts';
import { pairingBanner } from './pairing.ts';

const db = openDb();
const paths = filePaths(config.dataDir);
const server = createApp(db, paths);

server.listen(config.port, config.host, async () => {
  log.info(`pawhub server ${VERSION} listening on ${config.host}:${config.port}, data in ${config.dataDir}`);
  // First start (no phone paired yet): show a pairing code right away.
  if (deviceCount(db) === 0) {
    const { code, expiresAt } = issuePairingCode(db);
    console.log(await pairingBanner(code, expiresAt));
  }
});

// Daily cleanup of files nothing points at any more (7-day grace period).
const gc = () => {
  try {
    const n = collectGarbage(db, paths);
    if (n) log.info(`cleanup: removed ${n} unused file${n === 1 ? '' : 's'}`);
  } catch (e) {
    log.error('cleanup failed', e);
  }
};
setTimeout(gc, 60_000).unref();
setInterval(gc, 24 * 3600_000).unref();

const stop = () => {
  log.info('shutting down');
  server.close(() => {
    db.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
