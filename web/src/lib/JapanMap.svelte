<script lang="ts">
  import { onMount } from "svelte";
  import {
    Application,
    Assets,
    BufferImageSource,
    Sprite,
    Texture,
  } from "pixi.js";
  import pcUrl from "../assets/pc.png";
  import { buildPixelMap, SEA } from "./pixelMap";
  import { createScreenBuffer, renderScreen } from "./screen";
  import {
    fitView,
    panBy,
    SCREEN_HEIGHT,
    SCREEN_WIDTH,
    zoomAt,
    type MapView,
  } from "./viewport";

  type Props = {
    selectedId?: number | null;
    onhover?: (id: number | null, name: string | null) => void;
    onselect?: (id: number, name: string) => void;
    anchor?: "center" | "bottom-right";
  };

  let {
    selectedId = $bindable(null),
    onhover,
    onselect,
    anchor = "center",
  }: Props = $props();

  // pc.png の大きさと、透明にくり抜かれた画面の範囲（ドット単位）。
  // 絵を描き直して画面の位置が変わったらここを直す。
  const PC = { width: 142, height: 153 };
  const PC_SCREEN = { x: 22, y: 15, width: 98, height: 75 };
  // 画面の 1 画素は Mac の 1 ドットのこの分の 1 の大きさ
  const SCREEN_DENSITY = SCREEN_WIDTH / PC_SCREEN.width;
  const CLICK_TOLERANCE = 4;
  const WHEEL_ZOOM = 1.25;

  const map = buildPixelMap();
  const buf = createScreenBuffer();
  let view: MapView = fitView(map);

  let container: HTMLDivElement;
  let hoverId = $state<number | null>(null);
  let source: BufferImageSource | null = null;

  function draw() {
    if (!source) return;
    renderScreen(buf, map, view, hoverId, selectedId);
    source.update();
  }

  $effect(() => {
    // 読むだけで依存に登録され、変わるたびに描き直される
    void hoverId;
    void selectedId;
    draw();
  });

  function setHover(id: number | null) {
    if (id === hoverId) return;
    hoverId = id;
    onhover?.(id, id === null ? null : (map.names.get(id) ?? null));
  }

  onMount(() => {
    const app = new Application();
    let ready = false;
    let destroyed = false;

    const pcSprite = new Sprite();
    let screenSprite: Sprite | null = null;

    // 画面の位置（CSS ピクセル）と、画面の 1 画素の大きさ（CSS ピクセル）
    let screenX = 0;
    let screenY = 0;
    let pixelSize = 1;

    // Mac のドットも画面の画素もデバイスピクセルの整数倍になるよう、
    // Mac の拡大率を SCREEN_DENSITY の倍数に揃えて置く
    function layout() {
      const dpr = app.renderer.resolution;
      const { width, height } = app.screen;
      const fit = Math.floor(
        Math.min((width * dpr) / PC.width, (height * dpr) / PC.height),
      );
      const dev = Math.max(SCREEN_DENSITY, fit - (fit % SCREEN_DENSITY));
      const s = dev / dpr;
      const freeX = width - PC.width * s;
      const freeY = height - PC.height * s;
      const edge = anchor === "bottom-right";
      const ox = Math.round((edge ? freeX : freeX / 2) * dpr) / dpr;
      const oy = Math.round((edge ? freeY : freeY / 2) * dpr) / dpr;
      pcSprite.scale.set(s);
      pcSprite.position.set(ox, oy);

      screenX = ox + PC_SCREEN.x * s;
      screenY = oy + PC_SCREEN.y * s;
      pixelSize = s / SCREEN_DENSITY;
      screenSprite?.scale.set(pixelSize);
      screenSprite?.position.set(screenX, screenY);
    }

    /** CSS ピクセル座標 → 画面の画素座標（画面の外なら null） */
    function toScreen(e: MouseEvent) {
      const rect = container.getBoundingClientRect();
      const sx = (e.clientX - rect.left - screenX) / pixelSize;
      const sy = (e.clientY - rect.top - screenY) / pixelSize;
      if (sx < 0 || sy < 0 || sx >= SCREEN_WIDTH || sy >= SCREEN_HEIGHT) {
        return null;
      }
      return { sx, sy };
    }

    function hitAt(p: { sx: number; sy: number } | null): number | null {
      if (!p) return null;
      const id = buf.hitIds[Math.floor(p.sy) * SCREEN_WIDTH + Math.floor(p.sx)];
      return id === SEA ? null : id;
    }

    let drag: {
      clientX: number;
      clientY: number;
      view: MapView;
      moved: boolean;
    } | null = null;

    function updateCursor(p: { sx: number; sy: number } | null) {
      if (drag?.moved) container.style.cursor = "grabbing";
      else if (hitAt(p) !== null) container.style.cursor = "pointer";
      else if (p) container.style.cursor = "grab";
      else container.style.cursor = "default";
    }

    const onDown = (e: PointerEvent) => {
      if (!toScreen(e)) return;
      container.setPointerCapture(e.pointerId);
      drag = { clientX: e.clientX, clientY: e.clientY, view, moved: false };
    };

    const onMove = (e: PointerEvent) => {
      const p = toScreen(e);
      if (drag) {
        const dx = e.clientX - drag.clientX;
        const dy = e.clientY - drag.clientY;
        if (!drag.moved && Math.hypot(dx, dy) >= CLICK_TOLERANCE) {
          drag.moved = true;
          setHover(null);
        }
        if (drag.moved) {
          view = panBy(drag.view, dx / pixelSize, dy / pixelSize, map);
          draw();
        }
      } else {
        setHover(hitAt(p));
      }
      updateCursor(p);
    };

    const onUp = (e: PointerEvent) => {
      const p = toScreen(e);
      const wasClick = drag && !drag.moved;
      drag = null;
      if (container.hasPointerCapture(e.pointerId)) {
        container.releasePointerCapture(e.pointerId);
      }
      const id = hitAt(p);
      if (wasClick && id !== null) {
        selectedId = id;
        onselect?.(id, map.names.get(id) ?? "");
      }
      setHover(id);
      updateCursor(p);
    };

    const onLeave = () => {
      if (!drag) setHover(null);
    };

    const onWheel = (e: WheelEvent) => {
      const p = toScreen(e);
      if (!p) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? WHEEL_ZOOM : 1 / WHEEL_ZOOM;
      view = zoomAt(view, factor, p.sx, p.sy, map);
      draw();
      setHover(hitAt(p));
      updateCursor(p);
    };

    Promise.all([
      app.init({
        resizeTo: container,
        backgroundAlpha: 0,
        antialias: false,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
      }),
      Assets.load<Texture>(pcUrl),
    ])
      .then(([, pcTexture]) => {
        if (destroyed) {
          app.destroy({ removeView: true });
          return;
        }
        ready = true;
        container.appendChild(app.canvas);

        pcTexture.source.scaleMode = "nearest";
        pcSprite.texture = pcTexture;

        source = new BufferImageSource({
          resource: buf.pixels,
          width: SCREEN_WIDTH,
          height: SCREEN_HEIGHT,
          format: "rgba8unorm",
          scaleMode: "nearest",
        });
        screenSprite = new Sprite(new Texture({ source }));

        // 画面の四隅の丸みは、上に重ねる Mac の黒いベゼルが隠す
        app.stage.addChild(screenSprite, pcSprite);

        draw();
        layout();
        app.renderer.on("resize", layout);
      })
      .catch((err) => {
        console.error("JapanMap: 初期化に失敗しました", err);
      });

    container.addEventListener("pointerdown", onDown);
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerup", onUp);
    container.addEventListener("pointerleave", onLeave);
    container.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      destroyed = true;
      container.removeEventListener("pointerdown", onDown);
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerup", onUp);
      container.removeEventListener("pointerleave", onLeave);
      container.removeEventListener("wheel", onWheel);
      if (ready) {
        // pc.png のテクスチャは Assets のキャッシュに残すので破棄しない
        screenSprite?.texture.destroy(true);
        app.destroy({ removeView: true }, { children: true });
      }
      source = null;
    };
  });
</script>

<div
  bind:this={container}
  class="max-h-full w-full touch-none select-none"
  style:aspect-ratio="{PC.width} / {PC.height}"
  role="img"
  aria-label="日本の都道府県地図"
></div>
