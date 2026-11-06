<script lang="ts">
  import { geoMercator, geoPath } from "d3-geo";
  import { getPrefectures } from "./prefectures";

  type Props = {
    /** 選択中の県コード（双方向バインド可） */
    selectedId?: number | null;
    /** ホバー中の県が変わったとき */
    onhover?: (id: number | null, name: string | null) => void;
    /** 県が選択されたとき */
    onselect?: (id: number, name: string) => void;
  };

  let {
    selectedId = $bindable(null),
    onhover,
    onselect,
  }: Props = $props();

  const WIDTH = 600;
  const HEIGHT = 600;

  const features = getPrefectures();

  // 投影と path は一度だけ計算（データは不変）
  const paths = (() => {
    const projection = geoMercator().fitSize(
      [WIDTH, HEIGHT],
      { type: "FeatureCollection", features } as never,
    );
    const path = geoPath(projection);
    return features.map((f) => ({
      id: f.properties.id,
      name: f.properties.nam_ja,
      d: path(f) ?? "",
    }));
  })();

  let hoverId = $state<number | null>(null);

  function handleEnter(id: number, name: string) {
    hoverId = id;
    onhover?.(id, name);
  }
  function handleLeave() {
    hoverId = null;
    onhover?.(null, null);
  }
  function handleClick(id: number, name: string) {
    selectedId = id;
    onselect?.(id, name);
  }
</script>

<svg
  class="h-auto w-full select-none"
  viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
  role="img"
  aria-label="日本の都道府県地図"
  onmouseleave={handleLeave}
>
  {#each paths as p (p.id)}
    <path
      d={p.d}
      class="cursor-pointer stroke-white stroke-[0.5] transition-colors duration-100
        outline-none focus-visible:stroke-blue-700 focus-visible:stroke-[1.5]
        {p.id === selectedId
        ? 'fill-blue-600'
        : p.id === hoverId
          ? 'fill-blue-300'
          : 'fill-slate-300'}"
      role="button"
      tabindex="0"
      aria-label={p.name}
      onmouseenter={() => handleEnter(p.id, p.name)}
      onclick={() => handleClick(p.id, p.name)}
      onkeydown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          handleClick(p.id, p.name);
        }
      }}
    />
  {/each}
</svg>
