// Sync engine: pushes local edits and pending file uploads to the home server,
// then pulls everything that changed there. Runs on launch, when the app comes
// to the foreground, a few seconds after edits, every 5 minutes, and on demand.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import { RemoteChange, useStore } from '../store/store';
import { Collection, Synced } from '../store/types';
import { ApiError, fileExists, getServerConfig, onServerConfigChange, setServerConfig, sync, uploadFile } from './api';
import { markUploaded, pendingUploads, useFileIndexVersion } from './files';
import { getStorageMode, onStorageModeChange } from './storageMode';

const idlePhase = (): SyncPhase => (getStorageMode() === 'local' ? 'local' : getServerConfig() ? 'idle' : 'unpaired');

export type SyncPhase = 'local' | 'unpaired' | 'idle' | 'syncing' | 'offline' | 'error';

export interface SyncStatus {
  phase: SyncPhase;
  lastSyncAt?: string;
  error?: string;
  pendingRecords: number;
  pendingFiles: number;
}

interface SyncValue {
  status: SyncStatus;
  syncNow: () => Promise<void>;
}

const SyncContext = createContext<SyncValue | null>(null);

const BATCH = 200;
const PERIODIC_MS = 5 * 60_000;
const AFTER_EDIT_MS = 4000;

export function SyncProvider({ children }: { children: React.ReactNode }) {
  const { ready, pendingCount, getSyncSnapshot, applyRemote } = useStore();
  const [phase, setPhase] = useState<SyncPhase>(idlePhase());
  const [lastSyncAt, setLastSyncAt] = useState<string>();
  const [error, setError] = useState<string>();
  useFileIndexVersion(); // re-render as uploads finish
  const pendingFiles = pendingUploads().length;
  const running = useRef<Promise<void> | null>(null);
  const again = useRef(false);

  const runOnce = useCallback(async () => {
    if (getStorageMode() === 'local') {
      setPhase('local'); // local only: nothing leaves the phone
      return;
    }
    if (!getServerConfig()) {
      setPhase('unpaired');
      return;
    }
    setPhase('syncing');
    setError(undefined);
    try {
      // 1. Files first, so records never point at files the server lacks for long.
      for (const f of pendingUploads()) {
        if (!(await fileExists(f.fileId))) await uploadFile(f.localUri!, { fileId: f.fileId, name: f.name, mime: f.mime, petId: f.petId });
        markUploaded(f.fileId);
      }
      // 2. Push dirty records in batches, pulling as we go.
      const snap = getSyncSnapshot();
      const dirtyKeys = Object.keys(snap.dirty);
      const all = dirtyKeys
        .map((k): RemoteChange | null => {
          const i = k.indexOf(':');
          const collection = k.slice(0, i) as Collection;
          const id = k.slice(i + 1);
          const data = (snap.data[collection] as Synced[] | undefined)?.find((x) => x.id === id);
          return data ? { collection, id, data: data as RemoteChange['data'] } : null;
        })
        .filter((x): x is RemoteChange => !!x);

      let cursor = snap.cursor;
      let i = 0;
      let hasMore = true;
      while (i < all.length || hasMore) {
        const batch = all.slice(i, i + BATCH);
        i += batch.length;
        const res = await sync(cursor, batch);
        cursor = res.cursor;
        hasMore = res.hasMore;
        applyRemote(res.changes, res.cursor, [...res.accepted, ...res.rejected]);
        if (batch.length === 0 && !hasMore) break;
      }
      setLastSyncAt(new Date().toISOString());
      setPhase('idle');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setServerConfig(null); // token revoked on the server
        setError('This phone was disconnected from the server. Pair it again in Settings.');
        setPhase('unpaired');
      } else if (e instanceof ApiError && e.code === 'offline') {
        setPhase('offline');
      } else {
        setError(e instanceof Error ? e.message : String(e));
        setPhase('error');
      }
    }
  }, [getSyncSnapshot, applyRemote]);

  // Single-flight: if a sync is requested while one runs, run once more after.
  const syncNow = useCallback(async () => {
    if (running.current) {
      again.current = true;
      return running.current;
    }
    running.current = (async () => {
      do {
        again.current = false;
        await runOnce();
      } while (again.current);
    })().finally(() => {
      running.current = null;
    });
    return running.current;
  }, [runOnce]);

  // Launch + periodic + foreground + config changes.
  useEffect(() => {
    if (!ready) return;
    syncNow();
    const t = setInterval(syncNow, PERIODIC_MS);
    const sub = RNAppState.addEventListener('change', (s) => s === 'active' && syncNow());
    const onChange = () => {
      setPhase(idlePhase());
      syncNow();
    };
    const off = onServerConfigChange(onChange);
    const offMode = onStorageModeChange(onChange);
    return () => {
      clearInterval(t);
      sub.remove();
      off();
      offMode();
    };
  }, [ready, syncNow]);

  // Shortly after local edits.
  useEffect(() => {
    if (!ready || pendingCount === 0) return;
    const t = setTimeout(syncNow, AFTER_EDIT_MS);
    return () => clearTimeout(t);
  }, [ready, pendingCount, syncNow]);

  const value = useMemo(
    () => ({ status: { phase, lastSyncAt, error, pendingRecords: pendingCount, pendingFiles }, syncNow }),
    [phase, lastSyncAt, error, pendingCount, pendingFiles, syncNow],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync() {
  const v = useContext(SyncContext);
  if (!v) throw new Error('useSync must be used inside SyncProvider');
  return v;
}
