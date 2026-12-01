<script lang="ts" module>
  // How far the list reaches, kept while the app is open so coming back restores the same list.
  let keptPast = 14;
  let keptFuture = 42;
</script>

<script lang="ts">
  import { onMount } from 'svelte';
  import { scrollMemory } from '../lib/router.svelte.ts';
  import Icon from '../components/Icon.svelte';
  import MainTabs from '../components/MainTabs.svelte';
  import AddButton from '../components/AddButton.svelte';
  import { db } from '../lib/state.svelte.ts';
  import { flatten, hasProgress, slotInfo, statusOf } from '../lib/core.ts';
  import { fmtRecorded } from '../lib/record.ts';
  import { stepLabel } from '../lib/progression.ts';
  import { addDays, diffDays, fmtMonth, fmtWeekday, isoWeek, today as todayISO } from '../lib/dates.ts';
  import type { Feel, Workout } from '../lib/types.ts';
  import FeelMark from '../components/FeelMark.svelte';

  const today = todayISO();
  let pastDays = $state(keptPast);
  let futureDays = $state(keptFuture);
  $effect(() => {
    keptPast = pastDays;
    keptFuture = futureDays;
  });

  const byDate = $derived.by(() => {
    const map = new Map<string, Workout[]>();
    for (const w of db.workouts) map.set(w.date, [...(map.get(w.date) ?? []), w]);
    return map;
  });

  const days = $derived(Array.from({ length: pastDays + futureDays + 1 }, (_, i) => addDays(today, i - pastDays)));

  // Hide days with nothing on them (today always stays). Remembered on this device.
  const COMPACT_KEY = 'workouts:agenda-compact';
  let compact = $state(readCompact());
  function readCompact(): boolean {
    try { return localStorage.getItem(COMPACT_KEY) === '1'; } catch { return false; }
  }
  function toggleCompact() {
    compact = !compact;
    try { localStorage.setItem(COMPACT_KEY, compact ? '1' : '0'); } catch { /* not stored: fine */ }
  }
  const shown = $derived(compact ? days.filter((d) => d === today || byDate.has(d)) : days);
  const hasEarlier = $derived(db.workouts.some((w) => w.date < days[0]));
  /** Four weeks further back, or as far as the latest earlier workout if that's further, so there's always one more. */
  function showEarlier() {
    const before = db.workouts.reduce<string | undefined>((m, w) => (w.date < days[0] && (!m || w.date > m) ? w.date : m), undefined);
    pastDays = Math.max(pastDays + 28, before ? diffDays(before, today) : 0);
  }

  /** How a workout's only exercise felt, if it was marked. */
  function soleFeel(w: Workout): Feel | undefined {
    const flat = flatten(w.items);
    return flat.length === 1 ? w.results[flat[0].ex.id]?.feel : undefined;
  }

  function sub(w: Workout): string {
    const status = statusOf(w, today);
    const slot = slotInfo(db, w);
    const parts: string[] = [];
    // A programme that progresses: which week (or step) this one is.
    const pr = w.programmeId && w.step !== undefined ? db.programmes.find((p) => p.id === w.programmeId)?.progression : undefined;
    if (pr) parts.push(stepLabel(pr, w.step!));
    // A single exercise: show what was recorded, e.g. "42.5 kg", "5.4 km" or "1h 15min".
    const flat = flatten(w.items);
    if (flat.length === 1) {
      const recorded = fmtRecorded(flat[0].ex, w.results[flat[0].ex.id]);
      const r = w.results[flat[0].ex.id];
      if (recorded) parts.push(recorded);
      // Nothing recorded but some sets ticked, and not finished: how far it got, e.g. "3/6 sets".
      else if (status !== 'done' && flat[0].sets > 1 && (r?.setsDone ?? 0) > 0) parts.push(`${r!.setsDone}/${flat[0].sets} sets`);
      else if (!slot) parts.push(flat[0].ex.type === 'activity' ? 'Activity' : 'One-off');
      return parts.join(' · ');
    }
    if (!slot) parts.push('One-off');
    return parts.join(' · ');
  }

  // Whether today's row is off screen, and which way: then a button brings it back.
  let todayAway = $state<'up' | 'down' | undefined>();
  $effect(() => {
    void shown; // the row is re-made when the list changes
    const el = document.getElementById('today');
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // The sticky header and month label cover the top of the screen: there it doesn't count as seen.
    const io = new IntersectionObserver(([e]) => {
      todayAway = e.isIntersecting ? undefined : e.boundingClientRect.top < (e.rootBounds?.top ?? 0) ? 'up' : 'down';
    }, { rootMargin: `-${6 * (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16)}px 0px 0px 0px` }); // 6rem; rem isn't allowed here
    io.observe(el);
    // Scrolling right past today (one fling, or a jump) doesn't change whether it's seen: keep the arrow right.
    const onScroll = () => {
      if (todayAway) todayAway = el.getBoundingClientRect().top < 0 ? 'up' : 'down';
    };
    addEventListener('scroll', onScroll, { passive: true });
    return () => {
      io.disconnect();
      removeEventListener('scroll', onScroll);
    };
  });
  function backToToday() {
    const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('today')?.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'auto' });
  }

  // Back from a workout (or another screen): the same place as before. First time: today.
  onMount(() => {
    const y = scrollMemory.get('agenda');
    if (y !== undefined) scrollTo(0, y);
    else document.getElementById('today')?.scrollIntoView({ block: 'start' });
  });
</script>

<header class="bar main">
  <MainTabs active="workouts" />
  <AddButton />
  <a class="icon-btn" href="#/search" aria-label="Search exercises"><Icon name="search" /></a>
  <a class="icon-btn" href="#/settings" aria-label="Settings"><Icon name="settings" /></a>
</header>

<div class="top-row">
  {#if hasEarlier}<button class="btn small grow" onclick={showEarlier}>Show earlier</button>{/if}
  <button class="btn small grow" class:on={compact} aria-pressed={compact} onclick={toggleCompact}><Icon name="collapse" size={16} /> Hide empty days</button>
</div>

<ol class="days">
  {#each shown as date, i (date)}
    {@const list = byDate.get(date) ?? []}
    {@const prev = shown[i - 1]}
    <!-- With empty days hidden, the 1st or a Monday may be missing: compare with the day shown before. -->
    {#if !prev || prev.slice(0, 7) !== date.slice(0, 7)}
      <li class="month" aria-hidden="true">{fmtMonth(date)}</li>
    {/if}
    {#if prev && (isoWeek(prev) !== isoWeek(date) || diffDays(prev, date) >= 7)}
      <!-- The line between weeks, with the week number in the middle. -->
      <li class="week" aria-hidden="true"><span>Week {isoWeek(date)}</span></li>
    {/if}
    <li class="day" class:is-today={date === today} id={date === today ? 'today' : undefined}>
      <div class="date">
        <span>{date === today ? 'Today' : fmtWeekday(date)}</span>
        <b>{Number(date.slice(8))}</b>
      </div>
      <div class="list">
        {#each list as w (w.id)}
          {@const status = statusOf(w, today)}
          {@const solo = soleFeel(w)}
          <a class="w {status}" class:started={status !== 'done' && hasProgress(w)} href="#/w/{w.id}">
            <span class="emoji" aria-hidden="true">{w.emoji}</span>
            <span class="text">
              <span class="name">{w.name}</span>
              {#if sub(w) || solo}<span class="muted">{#if solo}<span class="feel-gap"><FeelMark feel={solo} /></span>{/if}{sub(w)}</span>{/if}
            </span>
            {#if status === 'done'}<span class="mark"><Icon name="check" size={14} /><span class="sr">Done</span></span>{/if}
            {#if status === 'today'}<span class="mark"><Icon name="play" size={12} /></span>{/if}
          </a>
        {:else}
          <p class="empty">Nothing planned</p>
        {/each}
      </div>
    </li>
  {/each}
</ol>

<button class="btn small wide more" onclick={() => (futureDays += 28)}>Show later</button>

{#if todayAway}
  <button class="btn small to-today" onclick={backToToday}><Icon name={todayAway} size={16} /> Today</button>
{/if}


<style>
  .more { margin: 0.5rem 0; }
  /* Back to today: floats at the bottom while today's row is scrolled away. */
  .to-today {
    position: fixed; z-index: 5; left: 50%; translate: -50% 0; bottom: calc(1rem + env(safe-area-inset-bottom));
    gap: 0.375rem; padding-inline: 1rem; border-radius: 999px;
    background: var(--accent); color: var(--accent-ink); box-shadow: 0 4px 16px rgb(0 0 0 / 0.4);
  }
  /* Show earlier and the empty-days toggle share the row above the list. */
  .top-row { display: flex; gap: 0.5rem; margin: 0.5rem 0; }
  .top-row .grow { flex: 1; }
  .top-row .on { background: var(--accent); color: var(--accent-ink); }
  .days { list-style: none; margin: 0; padding: 0; }
  .month { position: sticky; top: 3.5rem; z-index: 2; background: var(--bg); border-image-source: conic-gradient(var(--bg) 0 0); border-image-slice: 0 fill; border-image-outset: 0 100vmax; padding: 0.5rem 0.25rem; font-size: 0.8125rem; font-weight: 600; color: var(--muted); }
  .day { display: flex; gap: 0.625rem; margin-bottom: 0.5rem; scroll-margin-top: 6rem; }
  /* A line before each Monday separates the weeks, with the week number in the middle. */
  .week { display: flex; align-items: center; gap: 0.625rem; margin: 0.25rem 0 0.5rem; font-size: 0.75rem; font-weight: 600; color: var(--muted); }
  .week::before, .week::after { content: ''; flex: 1; border-top: 1px solid var(--line); }
  .date { width: 2.75rem; flex: none; text-align: center; font-size: 0.75rem; color: var(--muted); padding-top: 0.375rem; }
  .date b { display: block; font-size: 1.125rem; font-weight: 650; color: var(--text); border-radius: 10px; }
  /* Today's row: a faint tint behind the date and its workouts, with some room above and below. */
  .day.is-today { background: var(--today-tint); border-radius: var(--radius); padding: 0.375rem; margin: 0.75rem -0.375rem; }
  .is-today .date { color: var(--accent); }
  .is-today .date b { background: var(--accent); color: var(--accent-ink); }
  /* Two workouts side by side; a day with one leaves the other half empty. */
  .list { flex: 1; min-width: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.375rem; align-content: start; }
  .empty { grid-column: 1 / -1; color: var(--muted); font-size: 0.8125rem; padding: 0.625rem 0.25rem; }

  .w {
    position: relative; overflow: hidden;
    display: flex; align-items: center; gap: 0.5rem;
    min-height: 3.25rem; padding: 0.375rem 0.5rem;
    border: 2px solid transparent; border-radius: var(--radius);
    background: var(--card);
  }
  .text { flex: 1; min-width: 0; display: grid; }
  .name { font-weight: 600; font-size: 0.875rem; line-height: 1.2; overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: anywhere; }
  .text .muted { font-size: 0.75rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .w .emoji { width: 1.75rem; height: 1.75rem; font-size: 1rem; border-radius: 9px; }
  .feel-gap { margin-right: 0.3125rem; }
  .mark { position: absolute; top: 0.25rem; right: 0.25rem; }
  .done, .today { padding-right: 1.125rem; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

  .done { border-color: var(--ok-line); }
  .done .mark { color: var(--ok); }
  .planned { background: transparent; border: 2px dashed var(--line); }
  /* Today, not started yet: a plain solid grey border; the row's tint marks the day. */
  .today { border-color: var(--line); }
  /* Started but not finished, on any day (a set ticked or a value entered): the done colour, dotted. */
  .partial, .started { border: 2px dotted var(--ok-line); }
  /* Missed: red border and a slash across the card. */
  .missed {
    border-color: var(--bad-line);
    background: linear-gradient(to top right, transparent calc(50% - 1px), var(--bad-line) calc(50% - 1px), var(--bad-line) calc(50% + 1px), transparent calc(50% + 1px)), var(--card);
  }
  .missed .name { color: var(--muted); }
  .missed .emoji { filter: grayscale(1); }
</style>
