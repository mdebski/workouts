// Reading body measurements from a file exported elsewhere (a smart scale's app, a spreadsheet).
// A table with a header row: a date (and maybe time) column, and a column per measure,
// recognised by its heading. Comma, semicolon or tab separated.

import { DEFAULT_MEASURES } from './body.ts';
import { addDays, isISODate } from './dates.ts';
import type { Body, ISODate, Measure } from './types.ts';

/** Headings that mean each default measure, in lower case, matched as words anywhere in the heading. */
const HEADINGS: Record<string, RegExp> = {
  weight: /\b(weight|body ?weight|mass|kg|waga)\b/,
  fat: /\b(body ?fat|fat|bf|bfp|fat ?%|fat ?percent(age)?)\b/,
  bmr: /\b(bmr|basal|metabolic|metabolism)\b/,
};
// Headings that mention these are about something else, even if they name a measure ("fat mass", "fat-free weight").
const NOT: Record<string, RegExp> = {
  weight: /\b(fat|muscle|bone|water|lean|free|goal|target|bmi)\b/,
  fat: /\b(visceral|free|mass|kg|lb)\b/,
  bmr: /$^/,
};

/** Splits one line of a table, honouring quotes. */
function splitLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

const pad = (n: number | string) => String(n).padStart(2, '0');

/** A date and time in any of the usual shapes, or undefined. Day comes before month in d/m/y. */
export function parseWhen(text: string): { date: ISODate; time?: string } | undefined {
  const t = text.trim();
  if (/^\d{10}(\d{3})?$/.test(t)) {
    // A Unix timestamp, in seconds or milliseconds: local time on this device.
    const d = new Date(Number(t) * (t.length === 10 ? 1000 : 1));
    return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
  }
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T ,]+(\d{1,2}):(\d{2}))?/);
  let date: string | undefined;
  if (m) date = `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  else {
    m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?:[T ,]+(\d{1,2}):(\d{2}))?/);
    if (m) date = `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  }
  // A real day: 30 February doesn't come back the same.
  if (!m || !date || !isISODate(date) || addDays(date, 0) !== date) return undefined;
  const time = m[4] !== undefined && Number(m[4]) < 24 ? `${pad(m[4])}:${m[5]}` : undefined;
  return time ? { date, time } : { date };
}

/** A number from a cell: "82.4", "82,4", "82.4 kg", "18%"; undefined if there isn't one. */
function parseNumber(text: string): number | undefined {
  const m = text.replace(/\s/g, '').match(/^-?\d+(?:[.,]\d+)?/);
  if (!m) return undefined;
  const n = Number(m[0].replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
}

/** A column of readings found in the file. */
export interface ImportColumn {
  /** Its position in the file's rows. */
  index: number;
  heading: string;
  /** The measure it goes into: a default one (weight, fat, bmr) or a new one named after the heading. */
  measureId: string;
  name: string;
  unit: string;
  /** Readings in the column. */
  count: number;
  /** Whether it's taken unless unticked: the defaults, and measures already kept here. */
  wanted: boolean;
}

export interface BodyImport {
  columns: ImportColumn[];
  /** Rows that had no date that could be read. */
  skippedRows: number;
  /** One reading per row and column, by column index; built into body data by `bodyFrom`. */
  rows: { date: ISODate; time?: string; values: (number | undefined)[] }[];
}

/** The unit written after a value: "kg" in "78.5kg", "%" in "9.8%". */
const unitOf = (text: string) => text.replace(/\s/g, '').match(/^-?\d+(?:[.,]\d+)?([a-z%]{1,6})$/i)?.[1] ?? '';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * Reads a table of body measurements, or throws saying why it can't. `here` is the measures
 * already kept, so columns for them are ticked and go into them.
 */
export function parseBodyTable(text: string, here: Measure[] = DEFAULT_MEASURES): BodyImport {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) throw new Error('The file has no rows of readings.');
  const sep = ['\t', ';', ','].map((s) => [s, splitLine(lines[0], s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const raw = splitLine(lines[0], sep);
  const heads = raw.map((h) => h.toLowerCase().replace(/[_()[\]]/g, ' ').replace(/\s+/g, ' ').trim());

  const dateCol = heads.findIndex((h) => /\b(date|time|timestamp|day|datetime|data)\b/.test(h));
  if (dateCol < 0) throw new Error('No date column: one of the headings should say "date" or "time".');
  // A separate time column, if the date column holds only dates.
  const timeCol = heads.findIndex((h, i) => i !== dateCol && /^(time|hour|godzina)$/.test(h));

  const rows: BodyImport['rows'] = [];
  let skippedRows = 0;
  const cellsOf = lines.slice(1).map((l) => splitLine(l, sep));
  for (const cells of cellsOf) {
    const when = parseWhen(cells[dateCol] ?? '');
    if (!when) { skippedRows++; continue; }
    const time = when.time ?? (timeCol >= 0 ? parseWhen(`2000-01-01 ${cells[timeCol] ?? ''}`)?.time : undefined);
    // Zero or less is a scale that didn't measure it this time.
    const values = raw.map((_, i) => (i === dateCol || i === timeCol ? undefined : parseNumber(cells[i] ?? ''))).map((v) => (v !== undefined && v > 0 ? v : undefined));
    rows.push({ date: when.date, ...(time ? { time } : {}), values });
  }

  const columns: ImportColumn[] = [];
  const taken = new Set<string>();
  raw.forEach((heading, i) => {
    if (i === dateCol || i === timeCol) return;
    const count = rows.filter((r) => r.values[i] !== undefined).length;
    if (!count) return;
    const h = heads[i];
    const builtIn = DEFAULT_MEASURES.find((m) => !taken.has(m.id) && HEADINGS[m.id].test(h) && !NOT[m.id].test(h));
    // The name without a unit in brackets: "Body fat (%)" is "Body fat".
    const name = builtIn?.name ?? (heading.replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ').trim() || heading);
    const sample = cellsOf.map((c) => c[i] ?? '').find((c) => unitOf(c));
    const bracket = heading.match(/[([]\s*([^)\]]{1,8})\s*[)\]]/)?.[1] ?? '';
    const unit = builtIn?.unit ?? (sample ? unitOf(sample) : bracket);
    const existing = here.find((m) => m.id === builtIn?.id || m.name.trim().toLowerCase() === name.toLowerCase());
    const measureId = existing?.id ?? builtIn?.id ?? `m-${slug(name) || i}`;
    taken.add(measureId);
    columns.push({ index: i, heading, measureId, name: existing?.name ?? name, unit: existing?.unit ?? unit, count, wanted: !!existing });
  });
  if (!rows.length || !columns.length) throw new Error('No readings found: no rows with both a date and a number.');
  return { columns, skippedRows, rows };
}

/** The chosen columns as body data, ready to merge. */
export function bodyFrom(parsed: BodyImport, chosen: (c: ImportColumn) => boolean): Body {
  const body: Body = { measures: [], entries: [] };
  const raw = parsed.columns.filter(chosen);
  for (const c of raw) body.measures.push({ id: c.measureId, name: c.name, unit: c.unit });
  parsed.rows.forEach((r, row) => {
    for (const c of raw) {
      const v = r.values[c.index];
      if (v !== undefined) body.entries.push({ id: `import-${row}-${c.measureId}`, measureId: c.measureId, date: r.date, ...(r.time ? { time: r.time } : {}), value: v });
    }
  });
  return body;
}
