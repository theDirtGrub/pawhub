// pawhub-cli: admin commands, run inside the container:
//   docker compose exec pawhub pawhub-cli pair            new pairing code (+ QR)
//   docker compose exec pawhub pawhub-cli devices         list paired phones
//   docker compose exec pawhub pawhub-cli revoke <id>     unpair a phone
//   docker compose exec pawhub pawhub-cli backup [dir]    copy of the database + files (default /data/backups)
//   docker compose exec pawhub pawhub-cli cleanup         remove unused files now
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { issuePairingCode, listDevices, revokeDevice } from './auth.ts';
import { config } from './config.ts';
import { openDb } from './db.ts';
import { collectGarbage, filePaths } from './files.ts';
import { pairingBanner } from './pairing.ts';

const [cmd, arg] = process.argv.slice(2);
const db = openDb();

switch (cmd) {
  case 'pair': {
    const { code, expiresAt } = issuePairingCode(db);
    console.log(await pairingBanner(code, expiresAt));
    break;
  }
  case 'devices': {
    const rows = listDevices(db);
    if (!rows.length) console.log('No phones paired yet. Run: pawhub-cli pair');
    for (const d of rows)
      console.log(`${d.id}  ${d.name.padEnd(24)}  paired ${d.created_at.slice(0, 10)}  last seen ${d.last_seen_at?.slice(0, 16).replace('T', ' ') ?? 'never'}${d.revoked_at ? '  (revoked)' : ''}`);
    break;
  }
  case 'revoke': {
    if (!arg) fail('usage: pawhub-cli revoke <deviceId>   (see pawhub-cli devices)');
    console.log(revokeDevice(db, arg) ? `Revoked ${arg}. That phone has to pair again.` : `No active device ${arg}.`);
    break;
  }
  case 'backup': {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const dir = join(arg || join(config.dataDir, 'backups'), `pawhub-${stamp}`);
    mkdirSync(dir, { recursive: true });
    db.exec(`VACUUM INTO '${join(dir, 'pawhub.db').replace(/'/g, "''")}'`); // consistent copy while the server runs
    const tar = spawnSync('tar', ['-czf', join(dir, 'files.tar.gz'), '-C', config.dataDir, 'files'], { stdio: 'inherit' });
    if (tar.status !== 0) fail('tar failed; the database copy is in ' + dir);
    console.log(`Backup written to ${dir}\nRestore: stop the server, put pawhub.db in the data folder, unpack files.tar.gz there, start again.`);
    break;
  }
  case 'cleanup': {
    const n = collectGarbage(db, filePaths(config.dataDir));
    console.log(`Removed ${n} unused file${n === 1 ? '' : 's'}.`);
    break;
  }
  default:
    console.log(`pawhub-cli commands:
  pair            show a new pairing code (valid 15 minutes)
  devices         list paired phones
  revoke <id>     unpair a phone
  backup [dir]    copy the database and files (default ${join(config.dataDir, 'backups')})
  cleanup         remove files no record uses (older than 7 days)`);
    if (cmd && cmd !== 'help') process.exitCode = 1;
}
db.close();

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}
