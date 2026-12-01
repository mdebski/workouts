// Body measurements: the kinds measured (weight, body fat, BMR, or your own) and the readings.

import { addDays, diffDays, isISODate } from './dates.ts';
import type { Body, BodyEntry, ISODate, Measure } from './types.ts';

/** What a new device starts with. Fixed ids, so the same ones match across devices and imports. */
export const DEFAULT_MEASURES: Measure[] = [
  { id: 'weight', name: 'Weight', unit: 'kg' },
  { id: 'fat', name: 'Body fat', unit: '%' },
  { id: 'bmr', name: 'BMR', unit: 'kcal' },
];

export const emptyBody = (): Body => ({ measures: DEFAULT_MEASURES.map((m) => ({ ...m })), entries: [] });

const isTime = (s: unknown): s is string => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Body data from storage or a backup, cleaned up; older data without any gets the defaults. */
export function cleanBody(raw: unknown): Body {
  if (!raw || typeof raw !== 'object') return emptyBody();
  const r = raw as Partial<Body>;
  const measures: Measure[] = [];
  for (const m of Array.isArray(r.measures) ? r.measures : []) {
    if (!m || typeof m.id !== 'string' || typeof m.name !== 'string' || measures.some((o) => o.id === m.id)) continue;
    measures.push({ id: m.id, name: m.name.slice(0, 60), unit: typeof m.unit === 'string' ? m.unit.slice(0, 12) : '' });
  }
  const ids = new Set(measures.map((m) => m.id));
  const entries: BodyEntry[] = [];
  for (const e of Array.isArray(r.entries) ? r.entries : []) {
    if (!e || typeof e.id !== 'string' || !ids.has(e.measureId) || !isISODate(e.date) || typeof e.value !== 'number' || !Number.isFinite(e.value)) continue;
    entries.push({ id: e.id, measureId: e.measureId, date: e.date, ...(isTime(e.time) ? { time: e.time } : {}), value: e.value });
  }
  return { measures, entries };
}

/** Oldest first; readings without a time come before timed ones on the same day. */
export const byWhen = (a: BodyEntry, b: BodyEntry) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '');

/** The same reading: one measure, at the same moment, with the same value. */
const sameReading = (a: BodyEntry, b: BodyEntry) =>
  a.measureId === b.measureId && a.date === b.date && (a.time ?? '') === (b.time ?? '') && Math.abs(a.value - b.value) < 1e-9;

export interface BodyMergeSummary {
  measuresAdded: number;
  entriesAdded: number;
  /** Already here, so left out. */
  entriesSkipped: number;
}

/**
 * Adds what's new from `incoming` to `local`, in place. Measures match by id, then by name
 * (so "Weight" from another device is the same as here); readings match by id, or by
 * being the same reading (measure, day, time and value).
 */
export function mergeBody(local: Body, incoming: Body): BodyMergeSummary {
  const summary: BodyMergeSummary = { measuresAdded: 0, entriesAdded: 0, entriesSkipped: 0 };
  const idMap = new Map<string, string>();
  for (const m of incoming.measures) {
    const here = local.measures.find((o) => o.id === m.id) ?? local.measures.find((o) => o.name.trim().toLowerCase() === m.name.trim().toLowerCase());
    if (here) idMap.set(m.id, here.id);
    else {
      local.measures.push({ ...m });
      idMap.set(m.id, m.id);
      summary.measuresAdded++;
    }
  }
  const ids = new Set(local.entries.map((e) => e.id));
  for (const e of incoming.entries) {
    const measureId = idMap.get(e.measureId);
    if (!measureId) continue;
    const entry = { ...e, measureId };
    if (ids.has(e.id) || local.entries.some((o) => sameReading(o, entry))) {
      summary.entriesSkipped++;
      continue;
    }
    local.entries.push(entry);
    ids.add(e.id);
    summary.entriesAdded++;
  }
  return summary;
}

// ---- Chart ranges ----------------------------------------------------------

export type Range = '1m' | '3m' | '6m' | '1y' | 'all';
export const RANGES: { id: Range; label: string; days: number | null; name: string }[] = [
  { id: '1m', label: '1M', days: 31, name: 'last month' },
  { id: '3m', label: '3M', days: 92, name: 'last 3 months' },
  { id: '6m', label: '6M', days: 183, name: 'last 6 months' },
  { id: '1y', label: '1Y', days: 366, name: 'last year' },
  { id: 'all', label: 'All', days: null, name: 'all time' },
];

/** The first day a range shows, ending today; undefined for all time. */
export function rangeStart(range: Range, today: ISODate): ISODate | undefined {
  const days = RANGES.find((r) => r.id === range)?.days;
  return days ? addDays(today, -days + 1) : undefined;
}

/** A reading's place in time, in days from `from`, with the time of day as a fraction. */
export function dayPosition(from: ISODate, e: Pick<BodyEntry, 'date' | 'time'>): number {
  const [h, m] = (e.time ?? '12:00').split(':').map(Number);
  return diffDays(from, e.date) + (h * 60 + m) / 1440;
}

/** A measure's readings in a range, oldest first. */
export function readings(body: Body, measureId: string, from?: ISODate): BodyEntry[] {
  return body.entries.filter((e) => e.measureId === measureId && (!from || e.date >= from)).sort(byWhen);
}

// ---- Formatting --------------------------------------------------------------

const round = (n: number) => String(Math.round(n * 100) / 100);

/** A reading with its unit: "82.4 kg", "18.5%", "1650 kcal". */
export function fmtReading(value: number, unit: string): string {
  const n = round(value);
  return !unit ? n : unit === '%' ? `${n}%` : `${n} ${unit}`;
}

/** A change between readings: "+0.8 kg", "−1.2%". Empty when there's none. */
export function fmtBodyChange(from: number, to: number, unit: string): string {
  const d = to - from;
  if (Math.abs(d) < 0.005) return '';
  return (d > 0 ? '+' : '−') + fmtReading(Math.abs(d), unit);
}

/** A number typed in a form: "82,4" or "82.4"; undefined if empty or not a number. */
export function parseReading(text: string): number | undefined {
  const t = text.trim().replace(',', '.');
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
}
