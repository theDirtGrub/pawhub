import Storage from 'expo-sqlite/kv-store';
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useReducer, useRef } from 'react';
import { useDateFormat } from '../lib/dates';
import { nowIso } from '../lib/util';
import { AppState, Collection, COLLECTIONS, Draft, emptyState, ID, RecordOf, Synced } from './types';

// Local, offline-first copy of every record. Edits are applied immediately and
// flagged "dirty"; lib/sync.ts pushes dirty records to the home server and
// merges server changes back in with applyRemote().

const STORAGE_KEY = 'pawhub-state-v2';

export interface RemoteChange {
  collection: string;
  id: ID;
  data: Synced & Record<string, unknown>;
}

interface RootState {
  data: AppState;
  dirty: Record<string, true>; // "collection:id" awaiting push
  cursor: number; // highest server rev seen
}

const initial: RootState = { data: emptyState, dirty: {}, cursor: 0 };

const key = (c: string, id: ID) => `${c}:${id}`;

type Action =
  | { type: 'hydrate'; state: RootState }
  | { type: 'put'; items: { collection: Collection; item: Synced }[] }
  | { type: 'applyRemote'; changes: RemoteChange[]; cursor: number; cleared: string[] }
  | { type: 'resetSync' };

function putInto<T extends Synced>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [item, ...list];
  const copy = list.slice();
  copy[i] = item;
  return copy;
}

function reducer(state: RootState, action: Action): RootState {
  switch (action.type) {
    case 'hydrate':
      return { ...initial, ...action.state, data: { ...emptyState, ...action.state.data } };
    case 'put': {
      const data = { ...state.data } as Record<Collection, Synced[]>;
      const dirty = { ...state.dirty };
      for (const { collection, item } of action.items) {
        data[collection] = putInto(data[collection], item);
        dirty[key(collection, item.id)] = true;
      }
      return { ...state, data: data as unknown as AppState, dirty };
    }
    case 'applyRemote': {
      const data = { ...state.data } as Record<string, Synced[]>;
      const dirty = { ...state.dirty };
      action.cleared.forEach((k) => delete dirty[k]);
      for (const ch of action.changes) {
        if (!(COLLECTIONS as string[]).includes(ch.collection)) continue; // from a newer app version
        const list = data[ch.collection] ?? [];
        const local = list.find((x) => x.id === ch.id);
        // Keep an unsynced local edit if it is newer than what the server sent.
        if (local && dirty[key(ch.collection, ch.id)] && local.updatedAt > ch.data.updatedAt) continue;
        data[ch.collection] = putInto(list, ch.data);
        delete dirty[key(ch.collection, ch.id)];
      }
      return { data: data as unknown as AppState, dirty, cursor: Math.max(state.cursor, action.cursor) };
    }
    case 'resetSync': {
      // New server: everything local must be pushed again.
      const dirty: Record<string, true> = {};
      COLLECTIONS.forEach((c) => state.data[c].forEach((x) => (dirty[key(c, x.id)] = true)));
      return { ...state, dirty, cursor: 0 };
    }
  }
}

interface StoreValue {
  state: AppState; // includes tombstones; use usePetData/useLive for display
  dateFormat: string;
  ready: boolean;
  pendingCount: number;
  savePet: (pet: Draft<'pets'>) => void;
  removePet: (id: ID) => void;
  upsert: <C extends Collection>(collection: C, item: Draft<C>) => void;
  remove: (collection: Collection, id: ID) => void;
  // used by the sync engine
  getSyncSnapshot: () => RootState;
  applyRemote: (changes: RemoteChange[], cursor: number, cleared: string[]) => void;
  resetSync: () => void;
}

const StoreContext = createContext<StoreValue | null>(null);

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [root, dispatch] = useReducer(reducer, initial);
  const [ready, setReady] = React.useState(false);
  const rootRef = useRef(root);
  useLayoutEffect(() => {
    rootRef.current = root;
  }, [root]);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const raw = await Storage.getItemAsync(STORAGE_KEY);
        if (raw) dispatch({ type: 'hydrate', state: JSON.parse(raw) });
      } catch (e) {
        console.warn('Failed to load saved data', e);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      Storage.setItemAsync(STORAGE_KEY, JSON.stringify(root)).catch((e) => console.warn('Save failed', e));
    }, 300);
  }, [root, ready]);

  const upsert = useCallback(<C extends Collection>(collection: C, item: Draft<C>) => {
    dispatch({ type: 'put', items: [{ collection, item: { ...item, updatedAt: nowIso() } as Synced }] });
  }, []);

  const remove = useCallback((collection: Collection, id: ID) => {
    const cur = (rootRef.current.data[collection] as Synced[]).find((x) => x.id === id);
    if (!cur) return;
    dispatch({ type: 'put', items: [{ collection, item: { ...cur, deleted: true, updatedAt: nowIso() } }] });
  }, []);

  const savePet = useCallback((pet: Draft<'pets'>) => upsert('pets', pet), [upsert]);

  const removePet = useCallback((id: ID) => {
    const t = nowIso();
    const items: { collection: Collection; item: Synced }[] = [];
    COLLECTIONS.forEach((c) =>
      (rootRef.current.data[c] as (Synced & { petId: ID })[])
        .filter((x) => x.petId === id && !x.deleted)
        .forEach((x) => items.push({ collection: c, item: { ...x, deleted: true, updatedAt: t } })),
    );
    dispatch({ type: 'put', items });
    // Files stay on the server until its garbage collector sees nothing references them.
  }, []);

  const getSyncSnapshot = useCallback(() => rootRef.current, []);
  const applyRemote = useCallback(
    (changes: RemoteChange[], cursor: number, cleared: string[]) => dispatch({ type: 'applyRemote', changes, cursor, cleared }),
    [],
  );
  const resetSync = useCallback(() => dispatch({ type: 'resetSync' }), []);

  // Every screen reads the store, so including the date format here re-renders them all when it changes.
  const dateFormat = useDateFormat();
  const pendingCount = Object.keys(root.dirty).length;
  const value = useMemo(
    () => ({ state: root.data, dateFormat, ready, pendingCount, savePet, removePet, upsert, remove, getSyncSnapshot, applyRemote, resetSync }),
    [root.data, dateFormat, ready, pendingCount, savePet, removePet, upsert, remove, getSyncSnapshot, applyRemote, resetSync],
  );
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const v = useContext(StoreContext);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}

const live = <T extends Synced>(l: T[]) => l.filter((x) => !x.deleted);

/** Non-deleted records of one collection. */
export function useLive<C extends Collection>(c: C): RecordOf<C>[] {
  const { state } = useStore();
  return useMemo(() => live(state[c] as Synced[]) as RecordOf<C>[], [state, c]);
}

/** Everything belonging to one pet, already filtered and sorted. */
export function usePetData(petId: ID | undefined) {
  const { state } = useStore();
  return useMemo(() => {
    const mine = <T extends Synced & { petId: ID }>(l: T[]) => live(l).filter((x) => x.petId === petId);
    return {
      pet: live(state.pets).find((p) => p.id === petId),
      photos: mine(state.photos).sort((a, b) => b.takenAt.localeCompare(a.takenAt)),
      goals: mine(state.goals),
      sessions: mine(state.sessions).sort((a, b) => b.date.localeCompare(a.date)),
      toys: mine(state.toys),
      records: mine(state.records).sort((a, b) => b.date.localeCompare(a.date)),
      appointments: mine(state.appointments).sort((a, b) => a.start.localeCompare(b.start)),
    };
  }, [state, petId]);
}
