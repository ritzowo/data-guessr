<script lang="ts">
  import DeskScene, { type Paper } from "./lib/DeskScene.svelte";

  let selectedId = $state<number | null>(null);
  let selectedName = $state<string | null>(null);
  let hoverName = $state<string | null>(null);

  // 地域の情報はバックエンドから受け取る予定。今は県名だけを出す。
  const paper: Paper = $derived({
    title: selectedName ?? "―",
    body: hoverName ? `→${hoverName}` : "",
  });
</script>

<main class="h-screen w-screen overflow-hidden">
  <DeskScene
    bind:selectedId
    {paper}
    onhover={(_, name) => (hoverName = name)}
    onselect={(_, name) => (selectedName = name)}
  />

  <footer class="fixed bottom-2 left-3 text-xs text-slate-400">
    地図データ:
    <a
      class="underline"
      href="https://github.com/dataofjapan/land"
      target="_blank"
      rel="noreferrer"
    >
      dataofjapan/land
    </a>
    ／ フォント: k8x12
  </footer>
</main>
