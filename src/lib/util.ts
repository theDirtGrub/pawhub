import { theme } from '../theme';
import { DATE_FORMAT_LABEL, formatDate, getDateFormat } from './dates';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const nowIso = () => new Date().toISOString();

export const todayYmd = () => toYmd(new Date());

export function toYmd(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Parse "YYYY-MM-DD" as a local date (not UTC). */
export function parseYmd(s: string | undefined): Date | null {
  if (!s) return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return isNaN(d.getTime()) ? null : d;
}

export const isValidYmd = (s: string) => parseYmd(s) !== null;

/** Display a stored date in the user's chosen format (MM-DD-YYYY by default). */
export const fmtDate = (s: string | undefined) => formatDate(s);

/** "Thu 03-12-2026, 09:30" */
export function fmtDateTime(iso: string) {
  const d = new Date(iso);
  const day = d.toLocaleDateString(undefined, { weekday: 'short' });
  const time = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  return `${day} ${formatDate(iso)}, ${time}`;
}

/** Message for date validation alerts, in the user's format. */
export const dateHint = () => `Use ${DATE_FORMAT_LABEL[getDateFormat()]}, e.g. ${formatDate(todayYmd())}.`;

export function daysBetween(a: Date, b: Date) {
  return Math.round((b.getTime() - a.getTime()) / 86_400_000);
}

/** Time elapsed since a date: "5 mo", "2 yrs". Used for age and "with you" (gotcha day). */
export function ageFrom(birthday: string | undefined) {
  const b = parseYmd(birthday);
  if (!b) return null;
  const now = new Date();
  let months = (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth());
  if (now.getDate() < b.getDate()) months--;
  if (months < 0) return null;
  if (months < 12) return `${months} mo`;
  const y = Math.floor(months / 12);
  return `${y} yr${y === 1 ? '' : 's'}`;
}

export const SPECIES_EMOJI: Record<string, string> = {
  dog: '🐶',
  cat: '🐱',
  bird: '🐦',
  rabbit: '🐰',
  reptile: '🦎',
  fish: '🐟',
  other: '🐾',
};

export const PET_COLORS = theme.petColors;
