<script lang="ts">
  import JapanMap from "./lib/JapanMap.svelte";

  let selectedId = $state<number | null>(null);
  let selectedName = $state<string | null>(null);
  let hoverName = $state<string | null>(null);
</script>

<main
  class="mx-auto flex min-h-screen w-full max-w-[1600px] flex-col gap-6 px-6 py-8 text-slate-800 md:flex-row md:items-center md:gap-16"
>
  <!-- 左: 情報 -->
  <section class="flex flex-col gap-3 md:w-1/2">
    <h1 class="text-3xl font-bold tracking-tight">DataGuessr</h1>

    <p class="min-h-7 text-xl">
      {#if selectedName}
        選択中: <strong class="font-semibold text-blue-600">{selectedName}</strong>
      {:else}
        <span class="text-slate-400">都道府県をクリックしてください</span>
      {/if}
    </p>

    <p class="min-h-6 font-semibold text-blue-500">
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
  </section>

  <!-- 右: 地図（大きく表示） -->
  <section class="flex items-center justify-center md:h-[90vh] md:w-1/2">
    <JapanMap
      bind:selectedId
      onhover={(_, name) => (hoverName = name)}
      onselect={(_, name) => (selectedName = name)}
    />
  </section>
</main>
