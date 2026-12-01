<script lang="ts">
  import Icon from './Icon.svelte';

  /** The title of the main screens, doubling as a switch between them. Body is an icon, to fit. */
  let { active }: { active: 'workouts' | 'programmes' | 'body' } = $props();

  const TABS = [
    { id: 'workouts', label: 'Workouts', href: '#/', icon: false },
    { id: 'programmes', label: 'Programmes', href: '#/programmes', icon: false },
    { id: 'body', label: 'Body', href: '#/body', icon: true },
  ] as const;
</script>

<nav class="tabs" aria-label="Main sections">
  {#each TABS as t (t.id)}
    {#if t.id === active}
      <!-- The selected tab is the screen's heading; the router moves focus here after navigating. -->
      <h1 class="tab on" class:icon={t.icon} tabindex="-1" aria-current="page">{#if t.icon}<Icon name="body" size={24} /><span class="sr">{t.label}</span>{:else}{t.label}{/if}</h1>
    {:else if t.icon}
      <a class="tab icon" href={t.href} aria-label={t.label}><Icon name="body" size={24} /></a>
    {:else}
      <a class="tab" href={t.href}>{t.label}</a>
    {/if}
  {/each}
</nav>

<style>
  /* Bottoms lined up, so the active tab's underline sits at one height whichever tab it is. */
  .tabs { flex: 1; min-width: 0; display: flex; align-items: flex-end; gap: 0.5rem; }
  .tab {
    flex: none; margin: 0; padding: 0.25rem 0 0.125rem;
    font-size: clamp(0.9375rem, 4.1vw, 1.375rem); font-weight: 650; line-height: 1.2; white-space: nowrap;
    border-bottom: 3px solid transparent;
  }
  .tab.on { color: var(--text); border-bottom-color: var(--accent); }
  a.tab { color: var(--muted); }
  a.tab:hover { color: var(--text); }
  /* The icon tab is exactly as tall as a word tab (a line of text, padding and underline), icon centred. */
  .tab.icon { display: inline-flex; align-items: center; justify-content: center; height: calc(1.2em + 0.375rem + 3px); }
  /* The narrowest phones: a little smaller still, so three tabs and three buttons fit. */
  @media (max-width: 22rem) {
    .tabs { gap: 0.375rem; }
    .tab { font-size: 0.875rem; }
  }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
