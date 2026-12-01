<script lang="ts">
  import Icon from '../components/Icon.svelte';
  import MainTabs from '../components/MainTabs.svelte';
  import Sheet from '../components/Sheet.svelte';
  import LineChart from '../components/LineChart.svelte';
  import { addReadings, db, removeMeasure, removeReading, saveMeasure } from '../lib/state.svelte.ts';
  import { RANGES, byWhen, dayPosition, fmtBodyChange, fmtReading, isSmoothed, parseReading, rangeStart, readings, smooth, smoothingDays, type Range } from '../lib/body.ts';
  import { diffDays } from '../lib/dates.ts';
  import type { BodyEntry } from '../lib/types.ts';
  import { niceTicks } from '../lib/charts.ts';
  import { fmtDayAuto, fmtShort, today as todayISO } from '../lib/dates.ts';
  import { uid } from '../lib/core.ts';
  import type { Measure } from '../lib/types.ts';

  const today = todayISO();

  // The chart range, remembered on this device.
  const RANGE_KEY = 'workouts:body-range';
  let range = $state<Range>(readRange());
  function readRange(): Range {
    try {
      const r = localStorage.getItem(RANGE_KEY);
      return RANGES.some((o) => o.id === r) ? (r as Range) : '3m';
    } catch { return '3m'; }
  }
  function setRange(r: Range) {
    range = r;
    try { localStorage.setItem(RANGE_KEY, r); } catch { /* not stored: fine */ }
  }
  const from = $derived(rangeStart(range, today));
  const rangeName = $derived(RANGES.find((r) => r.id === range)!.name);

  // ---- Adding readings: one form for every measure, fill in any of them. ----
  let addOpen = $state(false);
  let addDate = $state(today);
  let values = $state<Record<string, string>>({});
  let addError = $state('');
  let focusId = $state('');

  function openAdd(measureId = '') {
    addDate = today;
    values = {};
    addError = '';
    focusId = measureId;
    addOpen = true;
  }
  // The measure whose Add was tapped gets the cursor.
  $effect(() => {
    if (addOpen && focusId) document.getElementById(`reading-${focusId}`)?.focus();
  });

  function saveReadings(e: SubmitEvent) {
    e.preventDefault();
    const out = [];
    for (const m of db.body.measures) {
      const v = parseReading(values[m.id] ?? '');
      if (v === undefined) continue;
      if (Number.isNaN(v)) return (addError = `${m.name}: that isn't a number.`);
      out.push({ measureId: m.id, date: addDate || today, value: v });
    }
    if (!out.length) return (addError = 'Fill in at least one.');
    addReadings(out);
    addOpen = false;
  }

  // ---- Adding and editing measures ----
  let measureOpen = $state(false);
  let editing = $state<Measure>({ id: '', name: '', unit: '' });
  let isNew = $state(true);
  let measureError = $state('');

  function openMeasure(m?: Measure) {
    isNew = !m;
    editing = m ? { ...m } : { id: uid(), name: '', unit: '' };
    measureError = '';
    measureOpen = true;
  }
  function saveEdited(e: SubmitEvent) {
    e.preventDefault();
    const name = editing.name.trim();
    if (!name) return (measureError = 'Give it a name.');
    if (db.body.measures.some((m) => m.id !== editing.id && m.name.trim().toLowerCase() === name.toLowerCase())) return (measureError = `There's already one called ${name}.`);
    saveMeasure({ id: editing.id, name: name.slice(0, 60), unit: editing.unit.trim().slice(0, 12) });
    measureOpen = false;
  }
  function deleteEdited() {
    const n = db.body.entries.filter((e) => e.measureId === editing.id).length;
    if (!confirm(`Delete ${editing.name}${n ? ` and its ${n} reading${n === 1 ? '' : 's'}` : ''}? This can't be undone.`)) return;
    removeMeasure(editing.id);
    measureOpen = false;
  }

  /**
   * What a chart draws: the readings themselves over a month or three; over longer ranges
   * only their moving average, since day-to-day swings would hide the trend.
   */
  function plotted(shown: BodyEntry[]): { points: { x: number; value: number; date: string; time?: string }[]; window: number } {
    if (!shown.length) return { points: [], window: 0 };
    const start = shown[0].date;
    if (!isSmoothed(range)) return { points: shown.map((e) => ({ x: dayPosition(start, e), value: e.value, date: e.date, time: e.time })), window: 0 };
    const days = RANGES.find((r) => r.id === range)!.days ?? diffDays(start, shown[shown.length - 1].date);
    const window = smoothingDays(days);
    return { points: smooth(shown, window).map((p) => ({ x: diffDays(start, p.date), value: p.value, date: p.date })), window };
  }

  // Each measure's list of readings, opened under its chart.
  let listOpen = $state<Record<string, boolean>>({});
</script>

<header class="bar main">
  <MainTabs active="body" />
  <button class="icon-btn add" aria-label="Add readings" aria-haspopup="dialog" onclick={() => openAdd()}><Icon name="plus" /></button>
  <a class="icon-btn" href="#/settings" aria-label="Settings"><Icon name="settings" /></a>
</header>

<div class="seg" role="group" aria-label="Chart range">
  {#each RANGES as r (r.id)}
    <button aria-pressed={range === r.id} aria-label={r.name} onclick={() => setRange(r.id)}>{r.label}</button>
  {/each}
</div>

{#each db.body.measures as m (m.id)}
  {@const all = readings(db.body, m.id)}
  {@const shown = readings(db.body, m.id, from)}
  {@const plot = plotted(shown)}
  {@const pts = plot.points}
  {@const fmtPlot = (v: number) => fmtReading(v, m.unit, plot.window > 0)}
  {@const latest = all.at(-1)}
  {@const fmt = (v: number) => fmtReading(v, m.unit)}
  <section class="card measure" aria-labelledby="m-{m.id}">
    <div class="head">
      <div class="name">
        <h2 id="m-{m.id}">{m.name}</h2>
        {#if latest}<span class="muted">{fmtDayAuto(latest.date)}</span>{/if}
      </div>
      <div class="now">
        {#if latest}<span class="value">{fmt(latest.value)}</span>{/if}
        {#if pts.length > 1}
          <!-- Smoothed, the change is the trend's: one odd reading at either end doesn't skew it. -->
          {@const change = fmtBodyChange(pts[0].value, pts[pts.length - 1].value, m.unit, plot.window > 0)}
          <span class="muted">{change ? `${change} since ${fmtShort(pts[0].date)}` : `no change since ${fmtShort(pts[0].date)}`}</span>
        {/if}
      </div>
      <button class="icon-btn edit" aria-label="Edit {m.name}" onclick={() => openMeasure(m)}><Icon name="edit" size={18} /></button>
    </div>

    {#if pts.length}
      {@const scale = niceTicks('count', Math.min(...pts.map((p) => p.value)), Math.max(...pts.map((p) => p.value)))}
      <!-- Placed in time: readings come when they come, so gaps between them show. -->
      <LineChart
        points={pts}
        ticks={scale.ticks} lo={scale.lo} hi={scale.hi} tickLabel={(v) => fmtReading(v, '')} fmtValue={fmtPlot}
        label="{m.name}, {rangeName}{plot.window ? `, ${plot.window}-day average` : ''}: {shown.length} reading{shown.length === 1 ? '' : 's'}, from {fmtPlot(pts[0].value)} on {fmtShort(pts[0].date)} to {fmtPlot(pts[pts.length - 1].value)} on {fmtShort(pts[pts.length - 1].date)}."
      />
      {#if plot.window}<p class="muted note">{plot.window}-day average</p>{/if}
    {:else}
      <p class="muted empty">{all.length ? `No readings in the ${rangeName}.` : 'No readings yet.'}</p>
    {/if}

    <div class="row actions">
      <button class="btn small grow" onclick={() => openAdd(m.id)}><Icon name="plus" size={18} /> Add</button>
      {#if shown.length}
        <button class="btn small grow" aria-expanded={!!listOpen[m.id]} aria-controls="list-{m.id}" onclick={() => (listOpen[m.id] = !listOpen[m.id])}>
          <Icon name="list" size={18} /> {listOpen[m.id] ? 'Hide readings' : 'Readings'}
        </button>
      {/if}
    </div>
    {#if listOpen[m.id] && shown.length}
      <ul class="readings" id="list-{m.id}">
        {#each [...shown].sort(byWhen).reverse() as e (e.id)}
          <li>
            <span class="when">{fmtDayAuto(e.date)}{e.time ? `, ${e.time}` : ''}</span>
            <span class="v">{fmt(e.value)}</span>
            <button class="icon-btn small" aria-label="Delete {fmt(e.value)} on {fmtDayAuto(e.date)}" onclick={() => removeReading(e.id)}><Icon name="trash" size={16} /></button>
          </li>
        {/each}
      </ul>
    {/if}
  </section>
{/each}

<button class="btn wide new" onclick={() => openMeasure()}><Icon name="plus" size={18} /> New measurement</button>
<p class="muted hint">Track anything else too: a waist, resting heart rate, muscle mass… Readings from a scale can be imported in settings.</p>

<Sheet bind:open={addOpen} label="Add readings">
  <form onsubmit={saveReadings}>
    <h2 class="sheet-title">Add readings</h2>
    <label class="field"><span>Date</span><input type="date" bind:value={addDate} max={today} required /></label>
    <div class="fields">
      {#each db.body.measures as m (m.id)}
        <label class="field">
          <span>{m.name}{m.unit ? ` (${m.unit})` : ''}</span>
          <input id="reading-{m.id}" type="text" inputmode="decimal" autocomplete="off" bind:value={values[m.id]} placeholder={readings(db.body, m.id).at(-1)?.value.toString() ?? ''} />
        </label>
      {/each}
    </div>
    <p class="muted">Fill in any of them; the rest are left out.</p>
    {#if addError}<p class="error" role="alert">{addError}</p>{/if}
    <button class="btn primary wide" type="submit">Save</button>
  </form>
</Sheet>

<Sheet bind:open={measureOpen} label={isNew ? 'New measurement' : `Edit ${editing.name}`}>
  <form onsubmit={saveEdited}>
    <h2 class="sheet-title">{isNew ? 'New measurement' : 'Edit measurement'}</h2>
    <label class="field"><span>Name</span><input type="text" bind:value={editing.name} placeholder="Waist" maxlength="60" autocomplete="off" required /></label>
    <label class="field"><span>Unit</span><input type="text" bind:value={editing.unit} placeholder="cm" maxlength="12" autocomplete="off" /></label>
    {#if measureError}<p class="error" role="alert">{measureError}</p>{/if}
    <button class="btn primary wide" type="submit">{isNew ? 'Add' : 'Save'}</button>
    {#if !isNew}<button class="btn danger wide del" type="button" onclick={deleteEdited}><Icon name="trash" size={18} /> Delete measurement</button>{/if}
  </form>
</Sheet>

<style>
  .add { color: var(--accent); }
  /* The chart range: a row of choices, the chosen one lit in the accent. */
  .seg { display: flex; gap: 0.25rem; padding: 0.25rem; margin-bottom: 0.75rem; border-radius: 99px; background: var(--card); }
  .seg button {
    flex: 1; min-height: 2.5rem; border: none; border-radius: 99px; background: none; color: var(--muted);
    font: inherit; font-weight: 600; cursor: pointer; font-variant-numeric: tabular-nums;
  }
  .seg button:hover { color: var(--text); }
  .seg button[aria-pressed='true'] { background: var(--accent); color: var(--accent-ink); }

  .measure { padding: 0.75rem 0.75rem 0.5rem; }
  .head { display: flex; align-items: flex-start; gap: 0.5rem; margin: 0 0 0.25rem 0.25rem; }
  .name { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow-wrap: anywhere; }
  .name h2 { margin: 0; color: var(--text); font-size: 1rem; font-weight: 650; }
  .now { display: flex; flex-direction: column; align-items: flex-end; text-align: right; }
  .value { font-size: 1.25rem; font-weight: 700; line-height: 1.2; font-variant-numeric: tabular-nums; }
  .edit { width: 2.25rem; height: 2.25rem; margin: -0.25rem -0.25rem 0 0; color: var(--muted); }
  .note { margin: 0 0.25rem; text-align: right; font-size: 0.75rem; }
  .empty { margin: 0.75rem 0.25rem; }
  .actions { margin-top: 0.5rem; }
  .readings { list-style: none; margin: 0.5rem 0 0; padding: 0; max-height: 18rem; overflow: auto; }
  .readings li { display: flex; align-items: center; gap: 0.5rem; padding: 0 0 0 0.25rem; border-top: 1px solid var(--raise); }
  .readings .when { flex: 1; color: var(--muted); font-size: 0.875rem; }
  .readings .v { font-variant-numeric: tabular-nums; font-weight: 600; }
  .readings .icon-btn.small { width: 2.5rem; height: 2.5rem; color: var(--muted); }
  .new { margin-top: 0.5rem; }
  .hint { margin: 0.75rem 0.25rem 0; }
  .sheet-title { color: var(--text); font-size: 1.125rem; margin: 0 0 0.75rem; }
  .fields { display: grid; grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr)); gap: 0 0.5rem; }
  .del { margin-top: 0.5rem; }
</style>
