// Launcher icon, picked from the home screen pictures. The dog paw is the
// default icon (app.json); the others are alternates registered with the
// expo-alternate-app-icons plugin. Their PNGs come from scripts/make-icons.py.
import { useSyncExternalStore } from 'react';
import type { ArtName } from '../components/splashArt';

type IconModule = typeof import('expo-alternate-app-icons');

// Loaded lazily: an older dev build without the native module must not crash.
let mod: IconModule | null | undefined;
function iconModule(): IconModule | null {
  if (mod === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      mod = require('expo-alternate-app-icons') as IconModule;
    } catch {
      mod = null;
    }
  }
  return mod;
}

// Alias names must match the "name" fields in app.json's plugin entry.
const ALIAS: Record<ArtName, string | null> = {
  'dog-paw': null,
  'cat-paw': 'CatPaw',
  bunny: 'Bunny',
  puppy: 'Puppy',
  cat: 'Cat',
};

export function appIconSupported(): boolean {
  try {
    return !!iconModule()?.supportsAlternateIcons;
  } catch {
    return false;
  }
}

function read(): ArtName {
  try {
    const name = iconModule()?.getAppIconName() ?? null;
    const hit = (Object.keys(ALIAS) as ArtName[]).find((k) => ALIAS[k] === name);
    return hit ?? 'dog-paw';
  } catch {
    return 'dog-paw';
  }
}

let current: ArtName | undefined;
const listeners = new Set<() => void>();

export async function setAppIcon(name: ArtName) {
  const m = iconModule();
  if (!m) throw new Error('this build cannot change its icon');
  await m.setAlternateAppIcon(ALIAS[name]);
  current = name;
  listeners.forEach((l) => l());
}

export function useAppIcon(): ArtName {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => (current ??= read()),
  );
}
