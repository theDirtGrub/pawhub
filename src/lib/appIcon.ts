// Launcher icon, picked from the home screen pictures, drawn in the skin's
// colour (green or grey). The green dog paw is the default icon (app.json);
// the others are alternates registered with the expo-alternate-app-icons
// plugin. Their PNGs come from scripts/make-icons.py.
import { useSyncExternalStore } from 'react';
import type { ArtName } from '../components/splashArt';
import { skinName, type SkinName } from '../theme';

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
// Grey ones are the same name plus "Grey"; the green dog paw is the default (null).
const BASE: Record<ArtName, string> = {
  'dog-paw': 'DogPaw',
  'cat-paw': 'CatPaw',
  bunny: 'Bunny',
  puppy: 'Puppy',
  cat: 'Cat',
};
const alias = (art: ArtName, skin: SkinName): string | null =>
  skin === 'grey' ? `${BASE[art]}Grey` : art === 'dog-paw' ? null : BASE[art];

export function appIconSupported(): boolean {
  try {
    return !!iconModule()?.supportsAlternateIcons;
  } catch {
    return false;
  }
}

function read(): ArtName {
  try {
    const name = (iconModule()?.getAppIconName() ?? null)?.replace(/Grey$/, '') ?? null;
    const hit = (Object.keys(BASE) as ArtName[]).find((k) => BASE[k] === name);
    return hit ?? 'dog-paw';
  } catch {
    return 'dog-paw';
  }
}

let current: ArtName | undefined;
const listeners = new Set<() => void>();

export async function setAppIcon(name: ArtName, skin: SkinName = skinName) {
  const m = iconModule();
  if (!m) throw new Error('this build cannot change its icon');
  await m.setAlternateAppIcon(alias(name, skin));
  current = name;
  listeners.forEach((l) => l());
}

/** Recolours the current icon for a new skin. Quietly does nothing on builds without the grey icons. */
export async function matchIconToSkin(skin: SkinName) {
  if (!appIconSupported()) return;
  try {
    await setAppIcon((current ??= read()), skin);
  } catch (e) {
    console.warn('Could not recolour the app icon', e);
  }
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
