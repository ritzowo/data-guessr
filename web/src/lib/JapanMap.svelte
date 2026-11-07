<script lang="ts">
  import { onMount } from "svelte";
  import {
    Application,
    Assets,
    BufferImageSource,
    Container,
    Graphics,
    Sprite,
    Texture,
  } from "pixi.js";
  import pcUrl from "../assets/pc.png";
  import { buildPixelMap, paint } from "./pixelMap";
  import {
    clampView,
    contains,
    fitView,
    toCell,
    zoomAt,
    type MapView,
    type Rect,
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
  const SCREEN_COLOR = 0xffffff;
  const CLICK_TOLERANCE = 4;

  const map = buildPixelMap();
  const pixels = new Uint8Array(map.width * map.height * 4);

  let container: HTMLDivElement;
  let hoverId = $state<number | null>(null);
  let source: BufferImageSource | null = null;

  function redraw() {
    if (!source) return;
    paint(pixels, map, hoverId, selectedId);
    source.update();
  }

  $effect(() => {
    // 読むだけで依存に登録され、変わるたびに塗り直される
    void hoverId;
    void selectedId;
    redraw();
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
    const mapLayer = new Container();
    const screenBg = new Graphics();
    const screenMask = new Graphics();
    let mapSprite: Sprite | null = null;

    let dpr = 1;
    let screen: Rect = { x: 0, y: 0, width: 0, height: 0 };
    let view: MapView = { zoom: 1, x: 0, y: 0 };

    function applyView() {
      if (!mapSprite) return;
      mapSprite.scale.set(view.zoom / dpr);
      mapSprite.position.set(view.x, view.y);
    }

    function layout() {
      dpr = app.renderer.resolution;
      const { width, height } = app.screen;
      const dev = Math.max(
        1,
        Math.floor(
          Math.min((width * dpr) / PC.width, (height * dpr) / PC.height),
        ),
      );
      const s = dev / dpr;
      const freeX = width - PC.width * s;
      const freeY = height - PC.height * s;
      const edge = anchor === "bottom-right";
      const ox = Math.round((edge ? freeX : freeX / 2) * dpr) / dpr;
      const oy = Math.round((edge ? freeY : freeY / 2) * dpr) / dpr;
      pcSprite.scale.set(s);
      pcSprite.position.set(ox, oy);

      screen = {
        x: ox + PC_SCREEN.x * s,
        y: oy + PC_SCREEN.y * s,
        width: PC_SCREEN.width * s,
        height: PC_SCREEN.height * s,
      };
      for (const g of [screenBg, screenMask]) {
        g.clear()
          .rect(screen.x, screen.y, screen.width, screen.height)
          .fill(SCREEN_COLOR);
      }
      view = fitView(screen, map.width, map.height, dpr);
      applyView();
    }

    function hitAt(px: number, py: number): number | null {
      if (!contains(screen, px, py)) return null;
      const cell = toCell(view, px, py, map.width, map.height, dpr);
      if (!cell) return null;
      const id = map.hitIds[cell.gy * map.width + cell.gx];
      return id === 0 ? null : id;
    }

    function localPoint(e: MouseEvent) {
      const rect = container.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    }

    let drag: {
      startX: number;
      startY: number;
      viewX: number;
      viewY: number;
      moved: boolean;
    } | null = null;

    function updateCursor(p: { x: number; y: number }) {
      if (drag?.moved) container.style.cursor = "grabbing";
      else if (hitAt(p.x, p.y) !== null) container.style.cursor = "pointer";
      else if (contains(screen, p.x, p.y)) container.style.cursor = "grab";
      else container.style.cursor = "default";
    }

    const onDown = (e: PointerEvent) => {
      const p = localPoint(e);
      if (!contains(screen, p.x, p.y)) return;
      container.setPointerCapture(e.pointerId);
      drag = {
        startX: p.x,
        startY: p.y,
        viewX: view.x,
        viewY: view.y,
        moved: false,
      };
    };

    const onMove = (e: PointerEvent) => {
      const p = localPoint(e);
      if (drag) {
        const dx = p.x - drag.startX;
        const dy = p.y - drag.startY;
        if (!drag.moved && Math.hypot(dx, dy) >= CLICK_TOLERANCE) {
          drag.moved = true;
          setHover(null);
        }
        if (drag.moved) {
          view = clampView(
            { zoom: view.zoom, x: drag.viewX + dx, y: drag.viewY + dy },
            screen,
            map.width,
            map.height,
            dpr,
          );
          applyView();
        }
      } else {
        setHover(hitAt(p.x, p.y));
      }
      updateCursor(p);
    };

    const onUp = (e: PointerEvent) => {
      const p = localPoint(e);
      const wasClick = drag && !drag.moved;
      drag = null;
      if (container.hasPointerCapture(e.pointerId)) {
        container.releasePointerCapture(e.pointerId);
      }
      if (wasClick) {
        const id = hitAt(p.x, p.y);
        if (id !== null) {
          selectedId = id;
          onselect?.(id, map.names.get(id) ?? "");
        }
      }
      setHover(hitAt(p.x, p.y));
      updateCursor(p);
    };

    const onLeave = () => {
      if (!drag) setHover(null);
    };

    const onWheel = (e: WheelEvent) => {
      const p = localPoint(e);
      if (!contains(screen, p.x, p.y)) return;
      e.preventDefault();
      const step = e.deltaY < 0 ? 1 : -1;
      view = zoomAt(
        view,
        view.zoom + step * Math.max(1, Math.round(view.zoom / 4)),
        p.x,
        p.y,
        screen,
        map.width,
        map.height,
        dpr,
      );
      applyView();
      setHover(hitAt(p.x, p.y));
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
          resource: pixels,
          width: map.width,
          height: map.height,
          format: "rgba8unorm",
          scaleMode: "nearest",
        });
        mapSprite = new Sprite(new Texture({ source }));

        // 下から: 画面の背景 → 地図（画面の範囲でマスク） → Mac の絵。
        // 画面の四隅の丸みは、上に重なる Mac の黒いベゼルが隠す。
        mapLayer.addChild(screenBg, mapSprite);
        mapLayer.mask = screenMask;
        app.stage.addChild(mapLayer, screenMask, pcSprite);

        redraw();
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
        mapSprite?.texture.destroy(true);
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
