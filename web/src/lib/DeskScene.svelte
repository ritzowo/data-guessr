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
  import papersUrl from "../assets/papers.png";
  import { buildPixelMap, SEA } from "./pixelMap";
  import { loadPixelFont, renderPixelText, type TextBox } from "./pixelText";
  import { createScreenBuffer, renderScreen } from "./screen";
  import {
    fitView,
    panBy,
    SCREEN_HEIGHT,
    SCREEN_WIDTH,
    zoomAt,
    type MapView,
  } from "./viewport";

  export type Paper = { title: string; body: string };

  type Props = {
    selectedId?: number | null;
    paper: Paper;
    onhover?: (id: number | null, name: string | null) => void;
    onselect?: (id: number, name: string) => void;
    /** 書類の ▶ ボタンが押されたとき */
    onnext?: () => void;
    /** ▶ ボタンを出すか */
    nextEnabled?: boolean;
  };

  let {
    selectedId = $bindable(null),
    paper,
    onhover,
    onselect,
    onnext,
    nextEnabled = false,
  }: Props = $props();

  // 画像の大きさと、画像の中の位置（ドット単位）。絵を描き直したらここを直す。
  const PC = { width: 142, height: 157 };
  const PC_SCREEN = { x: 22, y: 19, width: 98, height: 75 };
  const PAPER = { width: 99, height: 135 };
  const PAPER_TITLE = { x: 6, y: 6, width: 87, height: 12 };
  const PAPER_BODY = { x: 6, y: 24, width: 87, height: 94 };
  const NEXT_BUTTON = { x: 87, y: 120, width: 5, height: 9 };
  const INK = [0, 0, 0] as const;

  // 画面の 1 画素は Mac の 1 ドットのこの分の 1 の大きさ
  const SCREEN_DENSITY = SCREEN_WIDTH / PC_SCREEN.width;
  const CLICK_TOLERANCE = 4;
  const WHEEL_ZOOM = 1.25;

  const map = buildPixelMap();
  const buf = createScreenBuffer();
  let view: MapView = fitView(map);

  let container: HTMLDivElement;
  let hoverId = $state<number | null>(null);
  let screenSource: BufferImageSource | null = null;

  type TextLayer = {
    box: TextBox;
    pixels: Uint8Array;
    source: BufferImageSource;
  };
  let titleLayer: TextLayer | null = null;
  let bodyLayer: TextLayer | null = null;
  let nextSprite: Sprite | null = null;

  /** ▶ の形を 1 ドット = 1 ピクセルで描く（中央の行が一番長い三角形） */
  function triangleTexture(): Texture {
    const { width: w, height: h } = NEXT_BUTTON;
    const pixels = new Uint8Array(w * h * 4);
    const mid = (h - 1) / 2;
    for (let y = 0; y < h; y++) {
      const len = Math.min(w, Math.floor(mid - Math.abs(y - mid)) + 1);
      for (let x = 0; x < len; x++) {
        const o = (y * w + x) * 4;
        pixels.set([...INK, 255], o);
      }
    }
    return new Texture({
      source: new BufferImageSource({
        resource: pixels,
        width: w,
        height: h,
        format: "rgba8unorm",
        scaleMode: "nearest",
      }),
    });
  }

  function draw() {
    if (!screenSource) return;
    renderScreen(buf, map, view, hoverId, selectedId);
    screenSource.update();
  }

  function writeText(layer: TextLayer | null, text: string) {
    if (!layer) return;
    layer.pixels.set(renderPixelText(text, layer.box, INK));
    layer.source.update();
  }

  $effect(() => {
    // 読むだけで依存に登録され、変わるたびに描き直される
    void hoverId;
    void selectedId;
    draw();
  });

  $effect(() => {
    writeText(titleLayer, paper.title);
    writeText(bodyLayer, paper.body);
  });

  $effect(() => {
    // 先に読んでおかないと、nextSprite ができる前に依存として登録されない
    const enabled = nextEnabled;
    if (nextSprite) nextSprite.visible = enabled;
  });

  function setHover(id: number | null) {
    if (id === hoverId) return;
    hoverId = id;
    onhover?.(id, id === null ? null : (map.names.get(id) ?? null));
  }

  function createTextLayer(box: TextBox): TextLayer {
    const pixels = new Uint8Array(box.width * box.height * 4);
    const source = new BufferImageSource({
      resource: pixels,
      width: box.width,
      height: box.height,
      format: "rgba8unorm",
      scaleMode: "nearest",
    });
    return { box, pixels, source };
  }

  onMount(() => {
    const app = new Application();
    let ready = false;
    let destroyed = false;

    const pcSprite = new Sprite();
    const paperSprite = new Sprite();
    let screenSprite: Sprite | null = null;
    let titleSprite: Sprite | null = null;
    let bodySprite: Sprite | null = null;

    // 画面の位置（CSS ピクセル）と、画面の 1 画素の大きさ（CSS ピクセル）
    let screenX = 0;
    let screenY = 0;
    let pixelSize = 1;
    // ▶ ボタンの範囲（CSS ピクセル）
    let next = { x: 0, y: 0, width: 0, height: 0 };

    // 左半分に書類、右半分の右下に Mac を置く。どちらも同じ倍率にしてドットを揃える。
    // Mac のドットも画面の画素もデバイスピクセルの整数倍になるよう、
    // 倍率を SCREEN_DENSITY の倍数に揃える。
    function layout() {
      const dpr = app.renderer.resolution;
      const { width, height } = app.screen;
      const snap = (v: number) => Math.round(v * dpr) / dpr;
      const fit = Math.floor(
        Math.min(((width / 2) * dpr) / PC.width, (height * dpr) / PC.height),
      );
      const dev = Math.max(SCREEN_DENSITY, fit - (fit % SCREEN_DENSITY));
      const s = dev / dpr;

      const pcX = snap(width - PC.width * s);
      const pcY = snap(height - PC.height * s);
      pcSprite.scale.set(s);
      pcSprite.position.set(pcX, pcY);

      const paperX = snap((width / 2 - PAPER.width * s) / 2);
      const paperY = snap((height - PAPER.height * s) / 2);
      paperSprite.scale.set(s);
      paperSprite.position.set(paperX, paperY);
      titleSprite?.scale.set(s);
      titleSprite?.position.set(
        paperX + PAPER_TITLE.x * s,
        paperY + PAPER_TITLE.y * s,
      );
      bodySprite?.scale.set(s);
      bodySprite?.position.set(
        paperX + PAPER_BODY.x * s,
        paperY + PAPER_BODY.y * s,
      );
      next = {
        x: paperX + NEXT_BUTTON.x * s,
        y: paperY + NEXT_BUTTON.y * s,
        width: NEXT_BUTTON.width * s,
        height: NEXT_BUTTON.height * s,
      };
      nextSprite?.scale.set(s);
      nextSprite?.position.set(next.x, next.y);

      screenX = pcX + PC_SCREEN.x * s;
      screenY = pcY + PC_SCREEN.y * s;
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

    /** ▶ ボタンの上か。押しやすいよう、絵の周り 2 ドット分も含める */
    function overNext(e: MouseEvent): boolean {
      if (!nextEnabled) return false;
      const rect = container.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const margin = (next.width / NEXT_BUTTON.width) * 2;
      return (
        x >= next.x - margin &&
        x < next.x + next.width + margin &&
        y >= next.y - margin &&
        y < next.y + next.height + margin
      );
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

    let nextPressed = false;

    function updateCursor(p: { sx: number; sy: number } | null, e: MouseEvent) {
      if (drag?.moved) container.style.cursor = "grabbing";
      else if (overNext(e)) container.style.cursor = "pointer";
      else if (hitAt(p) !== null) container.style.cursor = "pointer";
      else if (p) container.style.cursor = "grab";
      else container.style.cursor = "default";
    }

    const onDown = (e: PointerEvent) => {
      nextPressed = overNext(e);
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
      updateCursor(p, e);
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
      if (nextPressed && overNext(e)) onnext?.();
      nextPressed = false;
      setHover(id);
      updateCursor(p, e);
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
      updateCursor(p, e);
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
      Assets.load<Texture>(papersUrl),
      loadPixelFont(),
    ])
      .then(([, pcTexture, papersTexture]) => {
        if (destroyed) {
          app.destroy({ removeView: true });
          return;
        }
        ready = true;
        container.appendChild(app.canvas);

        for (const t of [pcTexture, papersTexture]) {
          t.source.scaleMode = "nearest";
        }
        pcSprite.texture = pcTexture;
        paperSprite.texture = papersTexture;

        screenSource = new BufferImageSource({
          resource: buf.pixels,
          width: SCREEN_WIDTH,
          height: SCREEN_HEIGHT,
          format: "rgba8unorm",
          scaleMode: "nearest",
        });
        screenSprite = new Sprite(new Texture({ source: screenSource }));

        titleLayer = createTextLayer({ ...PAPER_TITLE, align: "center" });
        bodyLayer = createTextLayer(PAPER_BODY);
        titleSprite = new Sprite(new Texture({ source: titleLayer.source }));
        bodySprite = new Sprite(new Texture({ source: bodyLayer.source }));
        nextSprite = new Sprite(triangleTexture());
        nextSprite.visible = nextEnabled;

        // 画面の四隅の丸みは、上に重ねる Mac の黒いベゼルが隠す
        app.stage.addChild(
          paperSprite,
          titleSprite,
          bodySprite,
          nextSprite,
          screenSprite,
          pcSprite,
        );

        draw();
        writeText(titleLayer, paper.title);
        writeText(bodyLayer, paper.body);
        layout();
        app.renderer.on("resize", layout);
      })
      .catch((err) => {
        console.error("DeskScene: 初期化に失敗しました", err);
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
        // pc.png と papers.png のテクスチャは Assets のキャッシュに残すので破棄しない
        for (const sprite of [
          screenSprite,
          titleSprite,
          bodySprite,
          nextSprite,
        ]) {
          sprite?.texture.destroy(true);
        }
        app.destroy({ removeView: true }, { children: true });
      }
      screenSource = null;
      titleLayer = null;
      bodyLayer = null;
      nextSprite = null;
    };
  });
</script>

<div
  bind:this={container}
  class="fixed inset-0 touch-none select-none"
  role="img"
  aria-label="日本の都道府県地図と書類"
></div>
