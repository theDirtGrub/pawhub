// Date display & entry.
//
// STORAGE is always ISO "YYYY-MM-DD" (sorts correctly, unambiguous, what the
// server and calendars expect). What the user SEES and TYPES follows their
// preference: MM-DD-YYYY (US, default) or DD-MM-YYYY. Conversions happen
// only at the edges, here.
import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

export type DateFormat = 'DMY' | 'MDY';
export const DATE_FORMAT_LABEL: Record<DateFormat, string> = { DMY: 'DD-MM-YYYY', MDY: 'MM-DD-YYYY' };

// v2 key: the default changed to US, so ignore any earlier saved choice.
const KEY = 'pawhub-date-format-v2';
let format: DateFormat = 'MDY';
const listeners = new Set<() => void>();

export function loadDateFormat() {
  try {
    const v = Storage.getItemSync(KEY);
    if (v === 'DMY' || v === 'MDY') format = v;
  } catch {
    /* default */
  }
}
export const getDateFormat = () => format;
export function setDateFormat(f: DateFormat) {
  format = f;
  Storage.setItemSync(KEY, f);
  listeners.forEach((l) => l());
}
export function useDateFormat() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => format,
  );
}

const pad = (n: number) => String(n).padStart(2, '0');

function validYmd(y: number, m: number, d: number) {
  if (y < 1900 || y > 2200 || m < 1 || m > 12 || d < 1) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getMonth() !== m - 1 || dt.getDate() !== d) return null; // e.g. 31-02
  return `${y}-${pad(m)}-${pad(d)}`;
}

/**
 * Parse a typed/scanned date into ISO YYYY-MM-DD, or null.
 * Accepts -, /, . or space separators and 1-digit day/month.
 * A leading 4-digit year (2026-03-12) is always read as ISO.
 * Otherwise `as` decides the order: 'DMY' (12-03-2026) or 'MDY' (03-12-2026, US paperwork).
 */
export function parseDate(input: string, as: DateFormat = format): string | null {
  const t = input.trim();
  let m = t.match(/^(\d{4})[-/. ](\d{1,2})[-/. ](\d{1,2})$/);
  if (m) return validYmd(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{4})$/);
  if (!m) return null;
  const [a, b, y] = [+m[1], +m[2], +m[3]];
  return as === 'DMY' ? validYmd(y, b, a) : validYmd(y, a, b);
}

/** For ingesting US documents (vet bills, emails): MM-DD-YYYY → ISO. */
export const parseUsDate = (input: string) => parseDate(input, 'MDY');

/** ISO YYYY-MM-DD (or a full ISO timestamp) → display string in the user's format. */
export function formatDate(iso: string | undefined, f: DateFormat = format): string {
  if (!iso) return '';
  let y: number, mo: number, d: number;
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return iso;
    [y, mo, d] = [dt.getFullYear(), dt.getMonth() + 1, dt.getDate()];
  }
  return f === 'DMY' ? `${pad(d)}-${pad(mo)}-${y}` : `${pad(mo)}-${pad(d)}-${y}`;
}

/**
 * Live formatting while typing digits: "12032026" → "12-03-2026".
 * Leaves anything containing other separators or an ISO paste alone.
 */
export function maskDateInput(next: string, prev: string): string {
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(next)) return next; // pasted ISO
  const deleting = next.length < prev.length;
  const digits = next.replace(/\D/g, '').slice(0, 8);
  let out = digits.slice(0, 2);
  if (digits.length > 2 || (!deleting && digits.length === 2)) out += '-';
  out += digits.slice(2, 4);
  if (digits.length > 4 || (!deleting && digits.length === 4)) out += '-';
  out += digits.slice(4);
  return out;
}
