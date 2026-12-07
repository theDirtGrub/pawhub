// Visual theme ("skin"). Every colour and font in the app comes from here, so
// adding skins means adding another entry to SKINS.
//
// The chosen skin is read once at startup (styles are built from it), so
// switching skins restarts the app; see setSkin().
import Storage from 'expo-sqlite/kv-store';
import { reloadAppAsync } from 'expo';
import { Platform } from 'react-native';

export interface Skin {
  name: string;
  bg: string; // screen background
  card: string; // panels / code blocks
  text: string; // body text
  muted: string; // comments, secondary text
  border: string; // panel borders
  primary: string; // headings, prompts, default accent
  accent: string; // keys / labels (like YAML keys in an editor)
  onAccent: string; // text drawn on top of a filled accent
  danger: string;
  good: string;
  warn: string;
  radius: number;
  mono: string; // font family
  petColors: string[]; // accent choices offered for new pets
}

const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) ?? 'monospace';

const terminal: Skin = {
  name: 'green',
  bg: '#000000',
  card: '#0A0D0A',
  text: '#D6DED6',
  muted: '#6E7F6E',
  border: '#1E2B1E',
  primary: '#4AF626',
  accent: '#56B6C2',
  onAccent: '#000000',
  danger: '#FF5F56',
  good: '#4AF626',
  warn: '#FFB000',
  radius: 2,
  mono: MONO,
  petColors: ['#4AF626', '#FFB000', '#56B6C2', '#FF79C6', '#C678DD', '#61AFEF', '#FF5F56', '#E5C07B'],
};

export const SKINS = {
  // Black terminal / markdown-in-an-editor look, phosphor green.
  green: terminal,
  // Same layout with the green swapped for neutral greys.
  grey: {
    ...terminal,
    name: 'grey',
    card: '#0C0C0C',
    text: '#D4D4D4',
    muted: '#7A7A7A',
    border: '#262626',
    primary: '#BDBDBD',
    accent: '#8FA3AD',
    good: '#BDBDBD',
    petColors: ['#BDBDBD', '#FFB000', '#56B6C2', '#FF79C6', '#C678DD', '#61AFEF', '#FF5F56', '#E5C07B'],
  },
} satisfies Record<string, Skin>;

export type SkinName = keyof typeof SKINS;

const KEY = 'pawhub-skin';

// On the phone the SQLite key-value store writes synchronously. In the browser
// preview its writes are asynchronous and can be lost by the reload, so the
// preview uses localStorage instead.
export const prefs = {
  get: (k: string) => (Platform.OS === 'web' ? globalThis.localStorage?.getItem(k) : Storage.getItemSync(k)),
  set: (k: string, v: string) => (Platform.OS === 'web' ? globalThis.localStorage?.setItem(k, v) : Storage.setItemSync(k, v)),
};

function readSkinName(): SkinName {
  try {
    const v = prefs.get(KEY);
    return v && v in SKINS ? (v as SkinName) : 'green';
  } catch {
    return 'green';
  }
}

export const skinName: SkinName = readSkinName();
export const theme: Skin = SKINS[skinName];

/**
 * Save the skin and restart the app so every screen is rebuilt with it.
 * beforeRestart runs after the skin is saved (settings uses it to recolour the
 * app icon; on some phones that already restarts the app).
 */
export async function setSkin(name: SkinName, beforeRestart?: () => Promise<void>) {
  if (name === skinName) return;
  prefs.set(KEY, name);
  await beforeRestart?.().catch(() => {});
  if (Platform.OS === 'web') {
    window.location.reload(); // browser preview
    return;
  }
  try {
    await reloadAppAsync('skin changed');
  } catch (e) {
    console.warn('Could not restart app to apply skin', e);
  }
}
