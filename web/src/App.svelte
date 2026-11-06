<script lang="ts">
  import JapanMap from "./lib/JapanMap.svelte";

  let selectedId = $state<number | null>(null);
  let selectedName = $state<string | null>(null);
  let hoverName = $state<string | null>(null);
</script>

<main
  class="mx-auto flex max-w-2xl flex-col items-center gap-2 px-4 py-6 text-slate-800"
>
  <h1 class="text-2xl font-bold tracking-tight">日本地図</h1>

  <p class="min-h-6 text-lg">
    {#if selectedName}
      選択中: <strong class="font-semibold">{selectedName}</strong>
    {:else}
      <span class="text-slate-400">都道府県をクリックしてください</span>
    {/if}
  </p>

  <JapanMap
    bind:selectedId
    onhover={(_, name) => (hoverName = name)}
    onselect={(_, name) => (selectedName = name)}
  />

  <p class="min-h-6 font-semibold text-blue-600">
    {hoverName ? `▶ ${hoverName}` : "\u00a0"}
  </p>

  <footer class="mt-4 text-xs text-slate-400">
    地図データ:
    <a
      class="underline"
      href="https://github.com/dataofjapan/land"
      target="_blank"
      rel="noreferrer"
    >
      dataofjapan/land
    </a>
  </footer>
</main>
