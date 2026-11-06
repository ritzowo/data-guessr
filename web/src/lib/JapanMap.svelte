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
  const OKINAWA_ID = 47;

  const features = getPrefectures();
  const fc = {
    type: "FeatureCollection",
    features,
  } as never;

  const projection = geoMercator().fitSize([WIDTH, HEIGHT], fc);
  const path = geoPath(projection);

  const paths = features.map((f) => ({
    id: f.properties.id,
    name: f.properties.nam_ja,
    d: path(f) ?? "",
  }));

  // --- 沖縄インセット配置 ---
  // 日本列島は北東-南西に斜めで、沖縄は本土から大きく南西に離れている。
  // そのままだと矩形 viewBox に対して余白が多いため、沖縄を本土左上の
  // 空きスペースへ平行移動し、仕切り枠を添える（日本地図の定番表現）。
  const okinawaFeature = features.find((f) => f.properties.id === OKINAWA_ID)!;
  const okinawaName = okinawaFeature.properties.nam_ja;

  type Bounds = [[number, number], [number, number]];

  /** feature の最大面積ポリゴン（主要部）の投影後 bbox を返す */
  function mainIslandBounds(feature: (typeof features)[number]): Bounds {
    const geom = feature.geometry;
    const polys =
      geom.type === "MultiPolygon"
        ? geom.coordinates
        : geom.type === "Polygon"
          ? [geom.coordinates]
          : [];
    let best: Bounds | null = null;
    let bestArea = -1;
    for (const poly of polys) {
      const f = {
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: poly },
      } as never;
      const area = path.area(f);
      if (area > bestArea) {
        bestArea = area;
        best = path.bounds(f);
      }
    }
    return best ?? path.bounds(feature);
  }

  const okinawaBounds = mainIslandBounds(okinawaFeature);
  // 本土 bbox。東京都の小笠原諸島など遠方離島を含めると下方へ大きく
  // 伸びて余白になるため、各県の主要部(最大ポリゴン)の bbox を合成する。
  const mb: Bounds = (() => {
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const f of features) {
      if (f.properties.id === OKINAWA_ID) continue;
      const [[bx0, by0], [bx1, by1]] = mainIslandBounds(f);
      minX = Math.min(minX, bx0);
      minY = Math.min(minY, by0);
      maxX = Math.max(maxX, bx1);
      maxY = Math.max(maxY, by1);
    }
    return [
      [minX, minY],
      [maxX, maxY],
    ];
  })();

  // 沖縄本島を本土 bbox の左上に配置する。小さいので拡大して見せる。
  const INSET_MARGIN = 14;
  const INSET_SCALE = 1.8;
  const okW = okinawaBounds[1][0] - okinawaBounds[0][0];
  const okH = okinawaBounds[1][1] - okinawaBounds[0][1];
  const targetX = mb[0][0] + INSET_MARGIN;
  const targetY = mb[0][1] + INSET_MARGIN;
  // 本島 bbox 左上を基準に拡大してから目標位置へ。
  // transform は右から適用されるため scale → translate の順になる。
  const sx0 = okinawaBounds[0][0] * INSET_SCALE;
  const sy0 = okinawaBounds[0][1] * INSET_SCALE;
  const okinawaDX = targetX - sx0;
  const okinawaDY = targetY - sy0;
  const okinawaTransform = `translate(${okinawaDX} ${okinawaDY}) scale(${INSET_SCALE})`;

  const FRAME_PAD = 10;
  const frame = {
    x: targetX - FRAME_PAD,
    y: targetY - FRAME_PAD,
    w: okW * INSET_SCALE + FRAME_PAD * 2,
    h: okH * INSET_SCALE + FRAME_PAD * 2,
  };

  const PAD = 8;
  const [x0, y0] = mb[0];
  const [x1, y1] = mb[1];
  const viewBox = `${x0 - PAD} ${y0 - PAD} ${x1 - x0 + PAD * 2} ${y1 - y0 + PAD * 2}`;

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
  class="block h-full max-h-full w-full max-w-full select-none"
  {viewBox}
  role="img"
  aria-label="日本の都道府県地図"
  onmouseleave={handleLeave}
>
  {#each paths as p (p.id)}
    {#if p.id !== OKINAWA_ID}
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
    {/if}
  {/each}

  <!-- 沖縄インセット: 枠内にクリップして移動・拡大表示 -->
  <defs>
    <clipPath id="okinawa-clip">
      <rect x={frame.x} y={frame.y} width={frame.w} height={frame.h} rx="2" />
    </clipPath>
  </defs>
  <rect
    x={frame.x}
    y={frame.y}
    width={frame.w}
    height={frame.h}
    fill="none"
    class="stroke-slate-300 stroke-[0.8]"
    rx="2"
  />
  <!-- 本島の形（表示専用、クリックは下の透明 rect で受ける） -->
  <g clip-path="url(#okinawa-clip)" class="pointer-events-none">
    {#each paths.filter((p) => p.id === OKINAWA_ID) as p (p.id)}
      <path
        d={p.d}
        transform={okinawaTransform}
        class="stroke-white stroke-[0.3] transition-colors duration-100
          {p.id === selectedId
          ? 'fill-blue-600'
          : p.id === hoverId
            ? 'fill-blue-300'
            : 'fill-slate-300'}"
      />
    {/each}
  </g>
  <!-- 枠全体を沖縄のクリック/ホバー領域にする（小さい本島を押しやすく） -->
  <rect
    x={frame.x}
    y={frame.y}
    width={frame.w}
    height={frame.h}
    rx="2"
    fill="transparent"
    class="cursor-pointer outline-none"
    role="button"
    tabindex="0"
    aria-label={okinawaName}
    onmouseenter={() => handleEnter(OKINAWA_ID, okinawaName)}
    onclick={() => handleClick(OKINAWA_ID, okinawaName)}
    onkeydown={(e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        handleClick(OKINAWA_ID, okinawaName);
      }
    }}
  />
</svg>
