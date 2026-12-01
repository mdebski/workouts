<script lang="ts">
  import LineChart from './LineChart.svelte';
  import { fmtChange, fmtChartValue, niceTicks, type ChartSeries } from '../lib/charts.ts';
  import { fmtShort } from '../lib/dates.ts';
  import { fmtNum, gradesOf, isGradeKind } from '../lib/record.ts';

  /** One recorded value of one exercise, workout by workout. */
  let { series }: { series: ChartSeries } = $props();

  const pts = $derived(series.points);
  const first = $derived(pts[0]);
  const last = $derived(pts[pts.length - 1]);
  const scale = $derived(niceTicks(series.kind, Math.min(...pts.map((p) => p.value)), Math.max(...pts.map((p) => p.value))));
  // Grades show every rung only when there are few; otherwise every other one.
  const ticks = $derived(isGradeKind(series.kind) && scale.ticks.length > 6 ? scale.ticks.filter((_, i) => i % 2 === 0) : scale.ticks);

  // Axis labels are short; the unit is in the heading above.
  function tickLabel(v: number): string {
    if (isGradeKind(series.kind)) return gradesOf(series.kind)[v] ?? '';
    if (series.kind === 'time') {
      const s = Math.round(v);
      return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}h` : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
    }
    return fmtNum(v);
  }
  const fmt = (v: number) => fmtChartValue(series.kind, v);
  const change = $derived(pts.length > 1 ? fmtChange(series.kind, first.value, last.value) : '');
  const best = $derived(Math.max(...pts.map((p) => p.value)));
</script>

<figure class="chart card">
  <figcaption>
    <span class="name">
      <strong>{series.exercise.name}</strong>
      <span class="muted">{series.label}</span>
    </span>
    <span class="now">
      <span class="value">{fmt(last.value)}</span>
      {#if change}<span class="muted">{change} since {fmtShort(first.date)}</span>{:else if pts.length > 1}<span class="muted">no change</span>{/if}
    </span>
  </figcaption>
  <!-- Placed by workout, not by date: evenly spaced, with a wider gap where workouts were missed. -->
  <LineChart
    points={pts.map((p) => ({ x: p.slot, value: p.value, date: p.date }))}
    ticks={ticks} lo={scale.lo} hi={scale.hi} {tickLabel} fmtValue={fmt}
    label="{series.exercise.name}, {series.label.toLowerCase()}: {pts.length} recorded, from {fmt(first.value)} on {fmtShort(first.date)} to {fmt(last.value)} on {fmtShort(last.date)}; best {fmt(best)}."
  />
</figure>

<style>
  figure { margin: 0 0 0.5rem; padding: 0.75rem 0.75rem 0.25rem; }
  figcaption { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; margin: 0 0.25rem 0.25rem; }
  .name { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  .now { display: flex; flex-direction: column; align-items: flex-end; text-align: right; flex: none; }
  .value { font-size: 1.25rem; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; }
</style>
