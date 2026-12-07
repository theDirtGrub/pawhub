// Settings come from environment variables (set in docker-compose.yml / .env).
import { readFileSync } from 'node:fs';

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  host: process.env.HOST || '0.0.0.0',
  port: num(process.env.PORT, 8787),
  dataDir: process.env.DATA_DIR || '/data',
  // The address the phone uses to reach this server, e.g. http://192.168.1.20:8787
  // or https://pawhub.your-tailnet.ts.net. Only used for the pairing QR code.
  publicUrl: (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, ''),
  maxUploadMb: num(process.env.MAX_UPLOAD_MB, 100),
  logLevel: process.env.LOG_LEVEL || 'info',
  // Allowed browser origins (comma separated, or *). Off by default: the phone app needs no CORS.
  corsOrigins: (process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
  householdName: process.env.HOUSEHOLD_NAME || 'home',
};

export const VERSION: string = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
