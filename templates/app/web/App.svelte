<script lang="ts">
  let de = $state(localStorage.getItem('language') === 'de');
  let dark = $state(localStorage.getItem('theme') === 'dark');
  let ready = $state<boolean | null>(null);
  $effect(() => {
    document.documentElement.lang = de ? 'de' : 'en';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    localStorage.setItem('language',document.documentElement.lang);
    localStorage.setItem('theme',document.documentElement.dataset.theme);
  });
  async function check() {
    ready = null;
    try { ready = (await fetch('/readyz')).ok; }
    catch { ready = false; }
  }
  import {onMount} from 'svelte';
  onMount(()=>{void check()});
</script>

<header>
  <div><h1>__TITLE__</h1><small>tendstead</small></div>
  <button onclick={()=>de=!de} aria-label={de?'Switch to English':'Auf Deutsch wechseln'}>{de?'EN':'DE'}</button>
  <button onclick={()=>dark=!dark} aria-label={dark?(de?'Heller Modus':'Light mode'):(de?'Dunkler Modus':'Dark mode')}>{dark?'☀':'☾'}</button>
</header>
<section>
  <h2>{de?'Systemstatus':'Service status'}</h2>
  <p role="status">{ready===null?(de?'Prüfung läuft…':'Checking…'):ready?(de?'Bereit':'Ready'):(de?'Datenbank nicht erreichbar':'Database unavailable')}</p>
  <button disabled={ready===null} onclick={check}>{de?'Erneut prüfen':'Check again'}</button>
</section>
<style>
  :global(body){margin:0;background:var(--ts-surface-subtle);color:var(--ts-text);font-family:var(--ts-font)}
  header,section{max-width:48rem;margin:auto;padding:1.5rem}
  header{display:flex;align-items:center;gap:.5rem}
  header div{flex:1;min-width:0;overflow-wrap:anywhere}
  h1{font-size:1.5rem;margin:0}
  small{color:var(--ts-muted)}
  section{margin:2rem auto;background:var(--ts-surface);border:1px solid var(--ts-border);border-radius:1rem}
  h2{margin:0;font-size:1.25rem}
  button{font:inherit;background:var(--ts-selection);color:var(--ts-on-selection);border:0;border-radius:1rem;min-height:44px;min-width:44px;padding:.5rem .85rem;cursor:pointer}
  button:focus-visible{outline:2px solid var(--ts-focus)}
</style>
