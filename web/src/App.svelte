<script lang="ts">
  import { onMount } from "svelte";
  import DeskScene, { type Paper } from "./lib/DeskScene.svelte";
  import {
    formatYen,
    ItemCycle,
    loadHouseholdData,
    type HouseholdData,
  } from "./lib/householdData";

  // 表示だけの試作。ゲームのシステムができたら、書類の内容はサーバーから受け取る。

  let selectedId = $state<number | null>(null);
  let selectedName = $state<string | null>(null);
  let data = $state<HouseholdData | null>(null);
  let cycle = $state<ItemCycle | null>(null);
  let itemIndex = $state<number | null>(null);

  onMount(() => {
    loadHouseholdData()
      .then((d) => (data = d))
      .catch((err) => console.error("家計データの読み込みに失敗しました", err));
  });

  function select(name: string) {
    selectedName = name;
    if (!data) return;
    cycle = new ItemCycle(data.items.length);
    itemIndex = cycle.current;
  }

  function next() {
    if (cycle) itemIndex = cycle.next();
  }

  const paper: Paper = $derived.by(() => {
    const pref =
      data && selectedId !== null ? data.byPref.get(selectedId) : undefined;
    if (!data || !pref || itemIndex === null) {
      return { title: selectedName ?? "―", body: "" };
    }
    const item = data.items[itemIndex];
    return {
      title: selectedName ?? "",
      body: [
        pref.city,
        item.name,
        "1世帯あたり年間",
        formatYen(pref.values[itemIndex]),
        `全国 ${formatYen(data.national[itemIndex])}`,
      ].join("\n"),
    };
  });
</script>

<main class="h-screen w-screen overflow-hidden bg-neutral-800">
  <DeskScene
    bind:selectedId
    {paper}
    nextEnabled={itemIndex !== null}
    onselect={(_, name) => select(name)}
    onnext={next}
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
    ／ 家計データ: 独立行政法人 統計センター
    <a
      class="underline"
      href="https://www.nstac.go.jp/use/literacy/ssdse/"
      target="_blank"
      rel="noreferrer"
    >
      SSDSE-C-2026
    </a>
    を加工して作成 ／ フォント: k8x12
  </footer>
</main>
