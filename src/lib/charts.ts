// What the programme history charts show: for each exercise, one line per recorded value
// that can be plotted (weights, times, counts, distances and grades), over the dates done.

import { flatten, isLogged } from './core.ts';
import { formatDuration } from './duration.ts';
import { fmtNum, gradesOf, gradeRank, isGradeKind, isNumberKind, kindLabel, valuesFor } from './record.ts';
import type { Exercise, ISODate, RecordKind, Workout } from './types.ts';

export type ChartKind = Exclude<RecordKind, 'note'>;
/** `slot` is the workout's place in the programme's run of done and missed workouts, oldest first. */
export interface ChartPoint { date: ISODate; value: number; workoutId: string; slot: number }
export interface ChartSeries {
  key: string;
  exercise: Exercise;
  kind: ChartKind;
  /** "Weight", or "Weight 2" when the exercise records more than one weight. */
  label: string;
  points: ChartPoint[];
}

const plottable = (k: RecordKind): k is ChartKind => isNumberKind(k) || isGradeKind(k);

/** The n-th value of kind `k` in a workout's record of an exercise, as a number to plot. */
function valueOf(ex: Exercise, values: ReturnType<typeof valuesFor>, k: ChartKind, n: number): number | undefined {
  let seen = -1;
  for (let i = 0; i < ex.record.length; i++) {
    if (ex.record[i] !== k || ++seen !== n) continue;
    const v = values[i];
    if (isGradeKind(k)) {
      const rank = typeof v === 'string' ? gradeRank(k, v) : -1;
      return rank >= 0 ? rank : undefined;
    }
    return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
  }
  return undefined;
}

/**
 * One series per plottable value of each exercise, in the order given, keeping only those
 * with something recorded. `timeline` is the programme's done and missed workouts, oldest
 * first: each takes one step along the x axis, so missed ones leave a gap. Repeats of a kind are told apart
 * by their position ("the second weight"), so they survive edits to the record list.
 */
export function chartSeries(exercises: Exercise[], timeline: Workout[]): ChartSeries[] {
  const out: ChartSeries[] = [];
  for (const ex of exercises) {
    const kinds = new Map<ChartKind, number>();
    // Every kind the exercise has ever recorded, at its largest count.
    const seen = (record: RecordKind[]) => {
      const counts = new Map<ChartKind, number>();
      for (const k of record) if (plottable(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
      for (const [k, n] of counts) kinds.set(k, Math.max(kinds.get(k) ?? 0, n));
    };
    seen(ex.record);
    const instances = timeline.map((w, slot) => ({ w, slot, f: isLogged(w) ? flatten(w.items).find((f) => f.ex.id === ex.id) : undefined }));
    for (const { f } of instances) if (f) seen(f.ex.record);
    for (const [kind, count] of kinds) {
      for (let n = 0; n < count; n++) {
        const points: ChartPoint[] = [];
        for (const { w, slot, f } of instances) {
          if (!f) continue;
          const value = valueOf(f.ex, valuesFor(f.ex, w.results[ex.id]), kind, n);
          if (value !== undefined) points.push({ date: w.date, value, workoutId: w.id, slot });
        }
        if (points.length) out.push({ key: `${ex.id}:${kind}:${n}`, exercise: ex, kind, label: count > 1 ? `${kindLabel(kind)} ${n + 1}` : kindLabel(kind), points });
      }
    }
  }
  return out;
}

/** A value as shown on the chart: "42.5 kg", "1min 30s", "12×", "5.2 km", "7a+". */
export function fmtChartValue(kind: ChartKind, v: number): string {
  if (isGradeKind(kind)) return gradesOf(kind)[Math.round(v)] ?? '';
  if (kind === 'time') return formatDuration(v);
  return kind === 'weight' ? `${fmtNum(v)} kg` : kind === 'distance' ? `${fmtNum(v)} km` : `${fmtNum(v)}×`;
}

/** A change between two values: "+7.5 kg", "−30s", "+2 grades". Empty when there's no change. */
export function fmtChange(kind: ChartKind, from: number, to: number): string {
  const d = to - from;
  if (Math.abs(d) < 1e-9) return '';
  const sign = d > 0 ? '+' : '−';
  const a = Math.abs(d);
  if (isGradeKind(kind)) return `${sign}${a} grade${a === 1 ? '' : 's'}`;
  return sign + fmtChartValue(kind, a);
}

const TIME_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200];

/** About `target` evenly spaced, round tick values covering [min, max], and the domain they span. */
export function niceTicks(kind: ChartKind, min: number, max: number, target = 4): { ticks: number[]; lo: number; hi: number } {
  if (max - min < 1e-9) {
    // A flat line sits in the middle of a small range around its value.
    const pad = isGradeKind(kind) ? 1 : kind === 'time' ? 30 : Math.max(1, Math.abs(max) * 0.1);
    min -= pad; max += pad;
    if (min < 0 && !isGradeKind(kind)) { max -= min; min = 0; }
    if (isGradeKind(kind) && min < 0) { max -= min; min = 0; }
  }
  const raw = (max - min) / target;
  let step: number;
  if (isGradeKind(kind)) step = Math.max(1, Math.ceil(raw));
  else if (kind === 'time') step = TIME_STEPS.find((s) => s >= raw) ?? Math.ceil(raw / 3600) * 3600;
  else {
    const mag = 10 ** Math.floor(Math.log10(raw));
    step = ([1, 2, 2.5, 5, 10].find((m) => m * mag >= raw) ?? 10) * mag;
  }
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step / 1000; t += step) ticks.push(Math.round(t * 1e6) / 1e6);
  return { ticks, lo, hi };
}

export type Trend = 'up' | 'down';

/**
 * For the history table: whether each workout's values went up or down since the last
 * workout that recorded them, keyed by `${exerciseId}:${workoutId}`. Each value (the first
 * weight, the second, a time…) is compared with its own last one; a workout gets an arrow
 * only when its values moved one way. No change, or some up and some down, gets none.
 */
export function trends(series: ChartSeries[]): Map<string, Trend> {
  const moves = new Map<string, Set<Trend>>();
  for (const s of series) {
    for (let i = 1; i < s.points.length; i++) {
      const d = s.points[i].value - s.points[i - 1].value;
      if (Math.abs(d) < 1e-9) continue;
      const key = `${s.exercise.id}:${s.points[i].workoutId}`;
      if (!moves.has(key)) moves.set(key, new Set());
      moves.get(key)!.add(d > 0 ? 'up' : 'down');
    }
  }
  const out = new Map<string, Trend>();
  for (const [key, set] of moves) if (set.size === 1) out.set(key, [...set][0]);
  return out;
}
