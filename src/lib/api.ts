// HTTP client for the self-hosted PawHub server. The wire format is defined in
// SERVER_HANDOFF.md; keep the two in step.
import Storage from 'expo-sqlite/kv-store';
import { File, UploadType } from 'expo-file-system';
import type { RemoteChange } from '../store/store';

const CONFIG_KEY = 'pawhub-server';

export interface ServerConfig {
  baseUrl: string; // e.g. https://pawhub.tailnet-name.ts.net
  token: string;
  deviceId: string;
  serverId: string;
}

let config: ServerConfig | null = null;
const listeners = new Set<() => void>();

export function loadServerConfig() {
  try {
    const raw = Storage.getItemSync(CONFIG_KEY);
    config = raw ? JSON.parse(raw) : null;
  } catch {
    config = null;
  }
  return config;
}

export const getServerConfig = () => config;

export function setServerConfig(c: ServerConfig | null) {
  config = c;
  if (c) Storage.setItemSync(CONFIG_KEY, JSON.stringify(c));
  else Storage.removeItemSync(CONFIG_KEY);
  listeners.forEach((l) => l());
}

export function onServerConfigChange(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function normalizeBaseUrl(input: string) {
  let u = input.trim().replace(/\/+$/, '');
  if (!u || /^https?:\/\//i.test(u)) return u;
  // Tailscale serve gives *.ts.net names a real certificate on :443; anything else
  // bare (e.g. a LAN IP:port) is assumed to be the plain-HTTP LAN mode.
  const host = u.split(/[/:]/)[0].toLowerCase();
  return host.endsWith('.ts.net') ? `https://${u}` : `http://${u}`;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init: RequestInit & { baseUrl?: string; auth?: boolean; timeoutMs?: number } = {}): Promise<T> {
  const base = init.baseUrl ?? config?.baseUrl;
  if (!base) throw new ApiError(0, 'not_configured', 'No server configured');
  const headers: Record<string, string> = { Accept: 'application/json', ...(init.headers as Record<string, string>) };
  if (init.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';
  if (init.auth !== false && config?.token) headers.Authorization = `Bearer ${config.token}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 15_000);
  let res: Response;
  try {
    res = await fetch(`${base}${path}`, { ...init, headers, signal: ctrl.signal });
  } catch {
    throw new ApiError(0, 'offline', "Can't reach the server");
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let body: { error?: string; message?: string } = {};
    try {
      body = await res.json();
    } catch {
      /* not json */
    }
    throw new ApiError(res.status, body.error ?? `http_${res.status}`, body.message ?? `Server error ${res.status}`);
  }
  return res.status === 204 ? (undefined as T) : res.json();
}

// ---- endpoints ----

export const health = (baseUrl: string) =>
  request<{ ok: boolean; version: string; serverId: string }>('/api/v1/health', { baseUrl, auth: false, timeoutMs: 6000 });

export const pair = (baseUrl: string, code: string, deviceName: string) =>
  request<{ token: string; deviceId: string; serverId: string }>('/api/v1/auth/pair', {
    baseUrl,
    auth: false,
    method: 'POST',
    body: JSON.stringify({ code: code.replace(/[\s-]/g, '').toUpperCase(), deviceName }),
  });

export const me = () => request<{ deviceId: string; deviceName: string; householdName?: string }>('/api/v1/me');

export interface SyncResponse {
  cursor: number;
  hasMore: boolean;
  accepted: string[];
  rejected: string[];
  changes: (RemoteChange & { rev: number })[];
}

export const sync = (cursor: number, changes: RemoteChange[]) =>
  request<SyncResponse>('/api/v1/sync', { method: 'POST', body: JSON.stringify({ cursor, changes }), timeoutMs: 30_000 });

// ---- files ----

export function authHeaders(): Record<string, string> {
  return config?.token ? { Authorization: `Bearer ${config.token}` } : {};
}

export function fileUrl(fileId: string, variant: 'full' | 'thumb' = 'full', w = 400) {
  if (!config) return null;
  const base = `${config.baseUrl}/api/v1/files/${encodeURIComponent(fileId)}`;
  return variant === 'thumb' ? `${base}/thumb?w=${w}` : base;
}

export async function fileExists(fileId: string) {
  const url = fileUrl(fileId);
  if (!url) return false;
  try {
    const res = await fetch(url, { method: 'HEAD', headers: authHeaders() });
    return res.ok;
  } catch {
    throw new ApiError(0, 'offline', "Can't reach the server");
  }
}

export async function uploadFile(localUri: string, meta: { fileId: string; name: string; mime?: string; petId: string }) {
  const url = fileUrl(meta.fileId);
  if (!url) throw new ApiError(0, 'not_configured', 'No server configured');
  const task = new File(localUri).createUploadTask(url, {
    httpMethod: 'PUT',
    uploadType: UploadType.BINARY_CONTENT,
    mimeType: meta.mime ?? 'application/octet-stream',
    headers: {
      ...authHeaders(),
      'Content-Type': meta.mime ?? 'application/octet-stream',
      'X-File-Name': encodeURIComponent(meta.name),
      'X-Pet-Id': meta.petId,
    },
  });
  const res = await task.uploadAsync();
  if (!res || res.status < 200 || res.status >= 300) throw new ApiError(res?.status ?? 0, 'upload_failed', `Upload failed (${res?.status ?? 'no response'})`);
}
