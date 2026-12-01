<script lang="ts">
  import { dayOffset, fmtChange, fmtChartValue, niceTicks, type ChartSeries } from '../lib/charts.ts';
  import { fmtShort, fmtDayAuto } from '../lib/dates.ts';
  import { fmtNum, gradesOf, isGradeKind } from '../lib/record.ts';

  /** One recorded value of one exercise over time: a gradient line over a soft glow. */
  let { series }: { series: ChartSeries } = $props();

  const uid = $props.id();
  let width = $state(320);
  const H = 150;
  const M = { top: 12, right: 14, bottom: 24, left: 40 };

  const pts = $derived(series.points);
  const first = $derived(pts[0]);
  const last = $derived(pts[pts.length - 1]);
  const span = $derived(dayOffset(first.date, last.date));
  const scale = $derived(niceTicks(series.kind, Math.min(...pts.map((p) => p.value)), Math.max(...pts.map((p) => p.value))));

  const plotW = $derived(Math.max(40, width - M.left - M.right));
  const plotH = H - M.top - M.bottom;
  // Placed by date; when every point is on the same day, spread them evenly instead.
  const xOf = (i: number) =>
    pts.length === 1 ? M.left + plotW / 2
      : span > 0 ? M.left + (dayOffset(first.date, pts[i].date) / span) * plotW
        : M.left + (i / (pts.length - 1)) * plotW;
  const yOf = (v: number) => M.top + plotH - ((v - scale.lo) / (scale.hi - scale.lo || 1)) * plotH;

  const xy = $derived(pts.map((p, i) => [xOf(i), yOf(p.value)] as const));
  const line = $derived(xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(''));
  const area = $derived(xy.length > 1 ? `${line}L${xy[xy.length - 1][0].toFixed(1)},${M.top + plotH}L${xy[0][0].toFixed(1)},${M.top + plotH}Z` : '');

  // Axis labels are short; the unit is in the heading above.
  function tickLabel(v: number): string {
    if (isGradeKind(series.kind)) return gradesOf(series.kind)[v] ?? '';
    if (series.kind === 'time') {
      const s = Math.round(v);
      return s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}h` : s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`;
    }
    return fmtNum(v);
  }
  // Grades show every rung only when there are few; otherwise every other one.
  const ticks = $derived(isGradeKind(series.kind) && scale.ticks.length > 6 ? scale.ticks.filter((_, i) => i % 2 === 0) : scale.ticks);

  const change = $derived(pts.length > 1 ? fmtChange(series.kind, first.value, last.value) : '');
  const best = $derived(Math.max(...pts.map((p) => p.value)));

  // Hover or touch: the nearest point by date gets a crosshair and a label.
  let active = $state<number | null>(null);
  function pick(e: PointerEvent) {
    const svg = e.currentTarget as SVGSVGElement;
    const x = e.clientX - svg.getBoundingClientRect().left;
    let bestI = 0;
    for (let i = 1; i < xy.length; i++) if (Math.abs(xy[i][0] - x) < Math.abs(xy[bestI][0] - x)) bestI = i;
    active = bestI;
  }
  const tipLeft = $derived(active === null ? 0 : Math.min(Math.max(xy[active][0], 60), width - 60));
</script>

<figure class="chart card">
  <figcaption>
    <span class="name">
      <strong>{series.exercise.name}</strong>
      <span class="muted">{series.label}</span>
    </span>
    <span class="now">
      <span class="value">{fmtChartValue(series.kind, last.value)}</span>
      {#if change}<span class="muted">{change} since {fmtShort(first.date)}</span>{:else if pts.length > 1}<span class="muted">no change</span>{/if}
    </span>
  </figcaption>

  <div class="plot" bind:clientWidth={width}>
    <svg
      {width} height={H} viewBox="0 0 {width} {H}" role="img"
      aria-label="{series.exercise.name}, {series.label.toLowerCase()}: {pts.length} recorded, from {fmtChartValue(series.kind, first.value)} on {fmtShort(first.date)} to {fmtChartValue(series.kind, last.value)} on {fmtShort(last.date)}; best {fmtChartValue(series.kind, best)}."
      onpointermove={pick} onpointerdown={pick} onpointerleave={() => (active = null)}
    >
      <defs>
        <!-- The logo's gradient, violet to hot pink, across the plot. -->
        <linearGradient id="{uid}-stroke" gradientUnits="userSpaceOnUse" x1={M.left} y1="0" x2={M.left + plotW} y2="0">
          <stop offset="0" stop-color="#8b5cff" />
          <stop offset="0.5" stop-color="#d65cf5" />
          <stop offset="1" stop-color="#ff4fa8" />
        </linearGradient>
        <!-- The glow under the line fades out towards the bottom. -->
        <linearGradient id="{uid}-fade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#fff" stop-opacity="0.38" />
          <stop offset="1" stop-color="#fff" stop-opacity="0" />
        </linearGradient>
        <mask id="{uid}-mask" maskUnits="userSpaceOnUse" x="0" y="0" {width} height={H}>
          <rect x="0" y={M.top} {width} height={plotH} fill="url(#{uid}-fade)" />
        </mask>
      </defs>

      {#each ticks as t (t)}
        <line class="grid" x1={M.left} x2={M.left + plotW} y1={yOf(t)} y2={yOf(t)} />
        <text class="tick" x={M.left - 8} y={yOf(t)} text-anchor="end" dominant-baseline="middle">{tickLabel(t)}</text>
      {/each}
      <text class="tick" x={xy[0][0]} y={H - 6} text-anchor={pts.length === 1 ? 'middle' : 'start'}>{fmtShort(first.date)}</text>
      {#if pts.length > 1 && last.date !== first.date}<text class="tick" x={xy[xy.length - 1][0]} y={H - 6} text-anchor="end">{fmtShort(last.date)}</text>{/if}

      {#if area}<path d={area} fill="url(#{uid}-stroke)" mask="url(#{uid}-mask)" />{/if}
      {#if xy.length > 1}<path class="line" d={line} stroke="url(#{uid}-stroke)" />{/if}
      {#each xy as [x, y], i (i)}
        <circle class="dot" cx={x} cy={y} r={i === xy.length - 1 ? 5 : 3.5} fill="url(#{uid}-stroke)" />
      {/each}

      {#if active !== null}
        <line class="cross" x1={xy[active][0]} x2={xy[active][0]} y1={M.top} y2={M.top + plotH} />
        <circle class="dot focus" cx={xy[active][0]} cy={xy[active][1]} r="6" fill="url(#{uid}-stroke)" />
      {/if}
    </svg>
    {#if active !== null}
      <div class="tip" style:left="{tipLeft}px" aria-hidden="true">
        <strong>{fmtChartValue(series.kind, pts[active].value)}</strong>
        <span class="muted">{fmtDayAuto(pts[active].date)}</span>
      </div>
    {/if}
  </div>
</figure>

<style>
  figure { margin: 0 0 0.5rem; padding: 0.75rem 0.75rem 0.25rem; }
  figcaption { display: flex; justify-content: space-between; align-items: flex-start; gap: 0.75rem; margin: 0 0.25rem 0.25rem; }
  .name { display: flex; flex-direction: column; min-width: 0; overflow-wrap: anywhere; }
  .now { display: flex; flex-direction: column; align-items: flex-end; text-align: right; flex: none; }
  .value { font-size: 1.25rem; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; }
  .plot { position: relative; }
  svg { display: block; touch-action: pan-y; overflow: visible; }
  .grid { stroke: var(--raise); stroke-width: 1; }
  .tick { fill: var(--muted); font-size: 0.6875rem; font-variant-numeric: tabular-nums; }
  .line { fill: none; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
  .dot { stroke: var(--card); stroke-width: 2; }
  .cross { stroke: var(--line); stroke-width: 1; stroke-dasharray: 3 3; }
  .dot.focus { stroke-width: 2.5; }
  .tip {
    position: absolute; top: -0.25rem; transform: translate(-50%, -100%); pointer-events: none;
    display: flex; flex-direction: column; align-items: center; white-space: nowrap;
    padding: 0.25rem 0.5rem; border-radius: 8px; background: var(--raise); font-size: 0.8125rem;
    box-shadow: 0 4px 12px rgb(0 0 0 / 0.35);
  }
  .tip .muted { font-size: 0.75rem; }
</style>
