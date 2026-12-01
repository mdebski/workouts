import { emptyData, mergeData, migrate, type MergeSummary, syncProgramme, topUp, restepProgramme, deleteProgramme, deleteProgrammeAndWorkouts, uid, clone } from './core.ts';
import { today } from './dates.ts';
import type { BodyEntry, Data, Item, Measure, Programme, Workout } from './types.ts';

const KEY = 'workouts:v1';

function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return migrate(JSON.parse(raw));
  } catch (e) {
    // Keep the unreadable copy so nothing is lost, then start clean.
    console.error('Could not read saved data', e);
    const raw = localStorage.getItem(KEY);
    if (raw) localStorage.setItem(`${KEY}:corrupt:${Date.now()}`, raw);
  }
  return emptyData();
}

export const db: Data = $state(load());
export const ui = $state({ saveError: '' });

topUp(db, today());

$effect.root(() => {
  $effect(() => {
    const json = JSON.stringify(db);
    try {
      localStorage.setItem(KEY, json);
      ui.saveError = '';
    } catch {
      ui.saveError = 'Could not save. Storage may be full. Export a backup from settings.';
    }
  });
});

// Ask the browser not to evict our data under storage pressure.
navigator.storage?.persist?.().catch(() => {});

export const getWorkout = (id: string) => db.workouts.find((w) => w.id === id);
export const getProgramme = (id: string) => db.programmes.find((p) => p.id === id);

export function saveProgramme(p: Programme): void {
  const i = db.programmes.findIndex((o) => o.id === p.id);
  const isNew = i < 0;
  if (isNew) db.programmes.push(p);
  else db.programmes[i] = p;
  syncProgramme(db, isNew ? db.programmes.at(-1)! : db.programmes[i], today());
}

/** After a workout is finished or reopened: a progression by workouts done may move the planned ones on or back. */
export function restepFor(w: Workout): void {
  const p = w.programmeId ? getProgramme(w.programmeId) : undefined;
  if (p?.progression?.unit === 'workouts') restepProgramme(db, p, today());
}

export function removeProgramme(id: string): void {
  deleteProgramme(db, id, today());
}

export function removeProgrammeAndWorkouts(id: string): void {
  deleteProgrammeAndWorkouts(db, id);
}

export function saveWorkout(w: Workout): void {
  const i = db.workouts.findIndex((o) => o.id === w.id);
  if (i < 0) db.workouts.push(w);
  else db.workouts[i] = w;
}

export function removeWorkout(id: string): void {
  db.workouts = db.workouts.filter((w) => w.id !== id);
}

export function mergeIn(data: Data): MergeSummary {
  const local = snapshot();
  const before = new Set(local.programmes.map((p) => p.id));
  const summary = mergeData(local, data);
  db.programmes = local.programmes;
  db.workouts = local.workouts;
  db.body = local.body;
  // A programme that is new here gets its schedule laid out, so its future workouts appear too.
  for (const p of db.programmes) if (!before.has(p.id)) syncProgramme(db, p, today());
  topUp(db, today());
  return summary;
}

/** Adds an icon to the quick choices if it isn't there yet (it was picked from the keyboard). */
export function rememberEmoji(emoji: string): void {
  const e = emoji.trim();
  if (e && !db.settings.emoji.includes(e)) db.settings.emoji.push(e);
}

export function replaceAll(data: Data): void {
  db.programmes = data.programmes;
  db.workouts = data.workouts;
  db.settings = data.settings;
  db.body = data.body;
  topUp(db, today());
}

export const snapshot = (): Data => clone($state.snapshot(db) as Data);

export function blankProgramme(): Programme {
  return {
    id: uid(),
    name: '',
    emoji: '🏋️',
    items: [],
    schedule: { start: today(), repeat: { kind: 'weekdays', days: [1, 3, 5] }, end: { kind: 'count', n: 12 } },
    archived: false,
  };
}

export function blankWorkout(date: string): Workout {
  return { id: uid(), name: '', emoji: '🏃', date, items: [] as Item[], results: {} };
}

/** A new one-off workout like `w`: same name, icon and exercises, and the weights, times or notes
 *  it recorded; no date, nothing ticked off. */
/**
 * A new programme just like this one: the same exercises and schedule, starting today,
 * with nothing done yet. Every id is new, so the two never get mixed up.
 */
export function copyOfProgramme(p: Programme): Programme {
  const items = clone(p.items).map((it) => (it.type === 'superset' ? { ...it, id: uid(), items: it.items.map((s) => ({ ...s, id: uid() })) } : { ...it, id: uid() }));
  return {
    id: uid(),
    name: `${p.name} (copy)`.slice(0, 80),
    emoji: p.emoji,
    description: p.description,
    items,
    schedule: { ...clone(p.schedule), start: today() },
    archived: false,
  };
}

export function copyOfWorkout(w: Workout): Workout {
  const results: Workout['results'] = {};
  for (const [id, r] of Object.entries(clone(w.results))) {
    if (!r.values) continue;
    results[id] = { setsDone: 0, values: r.values, ...(r.dumbbells ? { dumbbells: true } : {}) };
  }
  return { id: uid(), name: w.name, emoji: w.emoji, date: '', items: clone(w.items), results };
}

// ---- Body measurements -----------------------------------------------------

export function addReadings(entries: Omit<BodyEntry, 'id'>[]): void {
  for (const e of entries) db.body.entries.push({ id: uid(), ...e });
}

export function removeReading(id: string): void {
  db.body.entries = db.body.entries.filter((e) => e.id !== id);
}

export function saveMeasure(m: Measure): void {
  const i = db.body.measures.findIndex((o) => o.id === m.id);
  if (i < 0) db.body.measures.push(m);
  else db.body.measures[i] = m;
}

/** Deletes a measure and all its readings. */
export function removeMeasure(id: string): void {
  db.body.measures = db.body.measures.filter((m) => m.id !== id);
  db.body.entries = db.body.entries.filter((e) => e.measureId !== id);
}
