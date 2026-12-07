// Where this phone keeps its data.
//   local:  everything stays on the phone; the sync engine never runs.
//   server: the phone syncs with the owner's home server (once paired).
// The beta build (APP_VARIANT=beta, see app.config.js) is always local and
// never shows the server options, so testers don't need a server.
// Switching to local keeps any pairing; switching back resumes syncing.
import { useSyncExternalStore } from 'react';
import { prefs } from '../theme';
import { IS_BETA_BUILD } from './appInfo';

export type StorageMode = 'local' | 'server';

export const IS_BETA = IS_BETA_BUILD;

const KEY = 'pawhub-storage-mode';
const listeners = new Set<() => void>();

function read(): StorageMode {
  if (IS_BETA) return 'local';
  try {
    const v = prefs.get(KEY);
    return v === 'local' || v === 'server' ? v : 'server';
  } catch {
    return 'server';
  }
}
let current = read();

export const getStorageMode = () => current;

export function setStorageMode(mode: StorageMode) {
  if (IS_BETA || mode === current) return;
  current = mode;
  prefs.set(KEY, mode);
  listeners.forEach((l) => l());
}

export function onStorageModeChange(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useStorageMode() {
  return useSyncExternalStore(onStorageModeChange, () => current);
}
