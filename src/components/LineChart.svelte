<script lang="ts" module>
  import type { ISODate } from '../lib/types.ts';
  /** `x` places the point along the axis (a workout number, a day…); the date is for labels. */
  export interface LinePoint { x: number; value: number; date: ISODate; time?: string }
</script>

<script lang="ts">
  import { fmtShort, fmtDayAuto } from '../lib/dates.ts';

  /** A gradient line over a soft glow, in the logo's colours, with a crosshair and label on touch. */
  interface Props {
    points: LinePoint[];
    /** The value axis: where its lines go, and the range it spans. */
    ticks: number[];
    lo: number;
    hi: number;
    tickLabel: (v: number) => string;
    /** A value in full, for the touch label: "42.5 kg". */
    fmtValue: (v: number) => string;
    /** Says what the chart shows, for screen readers. */
    label: string;
  }
  let { points: pts, ticks, lo, hi, tickLabel, fmtValue, label }: Props = $props();

  const uid = $props.id();
  let width = $state(320);
  const H = 150;
  const M = { top: 12, right: 14, bottom: 24, left: 40 };

  const first = $derived(pts[0]);
  const last = $derived(pts[pts.length - 1]);
  const span = $derived(last.x - first.x);
  const plotW = $derived(Math.max(40, width - M.left - M.right));
  const plotH = H - M.top - M.bottom;
  const xOf = (x: number) => (span > 0 ? M.left + ((x - first.x) / span) * plotW : M.left + plotW / 2);
  const yOf = (v: number) => M.top + plotH - ((v - lo) / (hi - lo || 1)) * plotH;

  const xy = $derived(pts.map((p) => [xOf(p.x), yOf(p.value)] as const));
  const line = $derived(xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(''));
  const area = $derived(xy.length > 1 ? `${line}L${xy[xy.length - 1][0].toFixed(1)},${M.top + plotH}L${xy[0][0].toFixed(1)},${M.top + plotH}Z` : '');
  // Many readings close together: a dot on each would be a blur, so only the line and the last dot.
  const dots = $derived(pts.length <= Math.max(8, plotW / 14));

  // Hover or touch: the nearest point along the axis gets a crosshair and a label.
  let active = $state<number | null>(null);
  function pick(e: PointerEvent) {
    const svg = e.currentTarget as SVGSVGElement;
    const x = e.clientX - svg.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < xy.length; i++) if (Math.abs(xy[i][0] - x) < Math.abs(xy[best][0] - x)) best = i;
    active = best;
  }
  const tipLeft = $derived(active === null ? 0 : Math.min(Math.max(xy[active][0], 60), width - 60));
</script>

<div class="plot" bind:clientWidth={width}>
  <svg {width} height={H} viewBox="0 0 {width} {H}" role="img" aria-label={label}
    onpointermove={pick} onpointerdown={pick} onpointerleave={() => (active = null)}>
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
      {#if dots || i === xy.length - 1}<circle class="dot" cx={x} cy={y} r={i === xy.length - 1 ? 5 : 3.5} fill="url(#{uid}-stroke)" />{/if}
    {/each}

    {#if active !== null}
      <line class="cross" x1={xy[active][0]} x2={xy[active][0]} y1={M.top} y2={M.top + plotH} />
      <circle class="dot focus" cx={xy[active][0]} cy={xy[active][1]} r="6" fill="url(#{uid}-stroke)" />
    {/if}
  </svg>
  {#if active !== null}
    <div class="tip" style:left="{tipLeft}px" aria-hidden="true">
      <strong>{fmtValue(pts[active].value)}</strong>
      <span class="muted">{fmtDayAuto(pts[active].date)}{pts[active].time ? `, ${pts[active].time}` : ''}</span>
    </div>
  {/if}
</div>

<style>
  .plot { position: relative; }
  svg { display: block; touch-action: pan-y; overflow: visible; }
  .grid { stroke: var(--raise); stroke-width: 1; }
  .tick { fill: var(--muted); font-size: 0.6875rem; font-variant-numeric: tabular-nums; }
  .line { fill: none; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
  .dot { stroke: var(--card); stroke-width: 2; }
  .cross { stroke: var(--line); stroke-width: 1; stroke-dasharray: 3 3; }
  .dot.focus { stroke-width: 2.5; }
  .tip {
    position: absolute; top: -0.25rem; transform: translate(-50%, -100%); pointer-events: none; z-index: 1;
    display: flex; flex-direction: column; align-items: center; white-space: nowrap;
    padding: 0.25rem 0.5rem; border-radius: 8px; background: var(--raise); font-size: 0.8125rem;
    box-shadow: 0 4px 12px rgb(0 0 0 / 0.35);
  }
  .tip .muted { font-size: 0.75rem; }
</style>
