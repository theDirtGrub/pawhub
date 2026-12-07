// Block-character pictures for the home screen splash. Pick one in settings.
// Only block glyphs (█ ▀ ▄ ▌ ▐) and ─ are used; they are drawn as rectangles.
// Unlike the skin, this changes live: no restart needed.
import { useMemo, useSyncExternalStore } from 'react';
import { PixelRatio, View } from 'react-native';
import { prefs, theme } from '../theme';

const RAW = {
  'dog-paw': [
    '  ▄▄   ▄▄  ',
    ' ████ ████ ',
    '▄▄  ▄▄▄  ▄▄',
    '██ █████ ██',
    '  ███████  ',
    '   ▀▀▀▀▀   ',
  ],
  'cat-paw': [
    '    ▄█▄ ▄█▄    ',
    ' ▄▄ ███ ███ ▄▄ ',
    '▐██▌▀█▀ ▀█▀▐██▌',
    ' ▀▀ ▄▄▄▄▄▄▄ ▀▀ ',
    '  ▄█████████▄  ',
    '  ▀██▀███▀██▀  ',
  ],
  bunny: [
    '  ▄         ▄  ',
    '  ▐█▄     ▄█▌  ',
    '   ██▌   ▐██   ',
    '   ▐██   ██▌   ',
    '    ██▄▄▄██    ',
    '  ▄█████████▄  ',
    ' ▐███████████▌ ',
    ' ▐██ █████ ██▌ ',
    '  ▀████ ████▀  ',
    '    ▀▀▀ ▀▀▀    ',
  ],
  puppy: [
    '  ▄▄▄▄▄▄▄▄▄▄▄  ',
    '▄██ ███████ ██▄',
    '███ █ ███ █ ███',
    '███ ███████ ███',
    '███ ███ ███ ███',
    '▀█▀ ▀██▀██▀ ▀█▀',
  ],
  cat: [
    '   █▄       ▄█   ',
    '   ███▄▄▄▄▄███   ',
    '   ███████████   ',
    '   ██ █████ ██   ',
    '── ████▄ ▄████ ──',
    '── ▀█████████▀ ──',
    '     ▀▀▀▀▀▀▀     ',
  ],
};

export type ArtName = keyof typeof RAW;
export const ART_NAMES = Object.keys(RAW) as ArtName[];
export const ART_LABELS: Record<ArtName, string> = {
  'dog-paw': 'dog paw',
  'cat-paw': 'cat paw',
  bunny: 'bunny',
  puppy: 'puppy',
  cat: 'cat',
};

const KEY = 'pawhub-splash-art';
const listeners = new Set<() => void>();

function read(): ArtName {
  try {
    const v = prefs.get(KEY);
    return v && v in RAW ? (v as ArtName) : 'dog-paw';
  } catch {
    return 'dog-paw';
  }
}
let current = read();

export function setArt(name: ArtName) {
  current = name;
  prefs.set(KEY, name);
  listeners.forEach((l) => l());
}

export function useArt() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => current,
  );
}

// Each glyph is a cell 0.6 wide by 1.0 tall. Drawn as solid rectangles, not
// text: Android's monospace font lacks some block glyphs and borrows them from
// fonts with other widths, which made the pictures crooked. The launcher icons
// (scripts/make-icons.py) use the same mapping.
type Rect = { x: number; y: number; w: number; h: number };

function cellRects(ch: string, x: number, y: number, w: number, h: number, line: number): Rect | null {
  const hw = Math.round(w / 2);
  const hh = Math.round(h / 2);
  switch (ch) {
    case '█':
      return { x, y, w, h };
    case '▀':
      return { x, y, w, h: hh };
    case '▄':
      return { x, y: y + hh, w, h: h - hh };
    case '▌':
      return { x, y, w: hw, h };
    case '▐':
      return { x: x + hw, y, w: w - hw, h };
    case '─':
      return { x, y: y + Math.round((h - line) / 2), w, h: line };
    default:
      return null;
  }
}

function layout(lines: string[], size: number) {
  const h = Math.max(2, PixelRatio.roundToNearestPixel(size));
  const w = Math.max(1, PixelRatio.roundToNearestPixel(size * 0.6));
  const line = Math.max(1, PixelRatio.roundToNearestPixel(size * 0.09));
  const rects: Rect[] = [];
  lines.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      const rect = cellRects(ch, c * w, r * h, w, h, line);
      if (!rect) return;
      // Merge with the previous rectangle when they touch on the same band, so no seams show.
      const prev = rects[rects.length - 1];
      if (prev && prev.y === rect.y && prev.h === rect.h && prev.x + prev.w === rect.x) prev.w += rect.w;
      else rects.push(rect);
    });
  });
  const cols = Math.max(...lines.map((l) => [...l].length));
  return { rects, width: cols * w, height: lines.length * h };
}

/** Draws a picture from solid blocks; `size` is the height of one row. */
export function SplashArt({ name, size = 18, color = theme.primary }: { name: ArtName; size?: number; color?: string }) {
  const { rects, width, height } = useMemo(() => layout(RAW[name], size), [name, size]);
  return (
    <View style={{ width, height }} accessibilityRole="image" accessibilityLabel={ART_LABELS[name]}>
      {rects.map((r, i) => (
        <View key={i} style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, backgroundColor: color }} />
      ))}
    </View>
  );
}
