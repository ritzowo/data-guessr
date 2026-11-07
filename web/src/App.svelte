<script lang="ts">
  import JapanMap from "./lib/JapanMap.svelte";

  let selectedId = $state<number | null>(null);
  let selectedName = $state<string | null>(null);
  let hoverName = $state<string | null>(null);
</script>

<main
  class="flex min-h-screen w-full flex-col gap-6 text-slate-800 md:flex-row md:gap-16"
>
  <section
    class="flex flex-col gap-3 px-6 pt-8 md:w-1/2 md:self-center md:py-8"
  >
    <h1 class="text-3xl font-bold tracking-tight">DataGuessr</h1>

    <p class="min-h-7 text-xl">
      {#if selectedName}
        選択中: <strong class="font-semibold text-blue-600"
          >{selectedName}</strong
        >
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

  <section
    class="flex items-end justify-end px-6 pb-8 md:h-screen md:w-1/2 md:p-0"
  >
    <JapanMap
      anchor="bottom-right"
      bind:selectedId
      onhover={(_, name) => (hoverName = name)}
      onselect={(_, name) => (selectedName = name)}
    />
  </section>
</main>
