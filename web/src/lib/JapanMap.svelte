<script lang="ts">
  import { onMount } from "svelte";
  import { Application, BufferImageSource, Sprite, Texture } from "pixi.js";
  import { buildPixelMap, paint } from "./pixelMap";

  type Props = {
    /** 選択中の県コード（双方向バインド可） */
    selectedId?: number | null;
    /** ホバー中の県が変わったとき */
    onhover?: (id: number | null, name: string | null) => void;
    /** 県が選択されたとき */
    onselect?: (id: number, name: string) => void;
  };

  let { selectedId = $bindable(null), onhover, onselect }: Props = $props();

  const map = buildPixelMap();
  const pixels = new Uint8Array(map.width * map.height * 4);

  let container: HTMLDivElement;
  let hoverId = $state<number | null>(null);
  let source: BufferImageSource | null = null;
  let sprite: Sprite | null = null;

  function redraw() {
    if (!source) return;
    paint(pixels, map, hoverId, selectedId);
    source.update();
  }

  $effect(() => {
    // hoverId / selectedId が変わったら塗り直す
    void hoverId;
    void selectedId;
    redraw();
  });

  /** CSS ピクセル座標から当たり判定用の県コードを引く */
  function hitTest(clientX: number, clientY: number): number | null {
    if (!sprite) return null;
    const rect = container.getBoundingClientRect();
    const gx = Math.floor((clientX - rect.left - sprite.x) / sprite.scale.x);
    const gy = Math.floor((clientY - rect.top - sprite.y) / sprite.scale.y);
    if (gx < 0 || gy < 0 || gx >= map.width || gy >= map.height) return null;
    const id = map.hitIds[gy * map.width + gx];
    return id === 0 ? null : id;
  }

  function setHover(id: number | null) {
    if (id === hoverId) return;
    hoverId = id;
    container.style.cursor = id === null ? "default" : "pointer";
    onhover?.(id, id === null ? null : (map.names.get(id) ?? null));
  }

  onMount(() => {
    const app = new Application();
    let ready = false;
    let destroyed = false;

    // ドットが滲まないよう、デバイスピクセル単位で整数倍に拡大して中央に置く
    function layout() {
      if (!sprite) return;
      const dpr = app.renderer.resolution;
      const { width, height } = app.screen;
      const devScale = Math.max(
        1,
        Math.floor(
          Math.min((width * dpr) / map.width, (height * dpr) / map.height),
        ),
      );
      const scale = devScale / dpr;
      sprite.scale.set(scale);
      sprite.x = Math.round(((width - map.width * scale) / 2) * dpr) / dpr;
      sprite.y = Math.round(((height - map.height * scale) / 2) * dpr) / dpr;
    }

    app
      .init({
        resizeTo: container,
        backgroundAlpha: 0,
        antialias: false,
        resolution: window.devicePixelRatio || 1,
        autoDensity: true,
      })
      .then(() => {
        if (destroyed) {
          app.destroy({ removeView: true });
          return;
        }
        ready = true;
        container.appendChild(app.canvas);

        source = new BufferImageSource({
          resource: pixels,
          width: map.width,
          height: map.height,
          format: "rgba8unorm",
          scaleMode: "nearest",
        });
        sprite = new Sprite(new Texture({ source }));
        app.stage.addChild(sprite);
        redraw();
        layout();
        app.renderer.on("resize", layout);
      });

    const onMove = (e: PointerEvent) => setHover(hitTest(e.clientX, e.clientY));
    const onLeave = () => setHover(null);
    const onClick = (e: MouseEvent) => {
      const id = hitTest(e.clientX, e.clientY);
      if (id === null) return;
      selectedId = id;
      onselect?.(id, map.names.get(id) ?? "");
    };
    container.addEventListener("pointermove", onMove);
    container.addEventListener("pointerleave", onLeave);
    container.addEventListener("click", onClick);

    return () => {
      destroyed = true;
      container.removeEventListener("pointermove", onMove);
      container.removeEventListener("pointerleave", onLeave);
      container.removeEventListener("click", onClick);
      if (ready) {
        app.destroy(
          { removeView: true },
          { children: true, texture: true, textureSource: true },
        );
      }
      source = null;
      sprite = null;
    };
  });
</script>

<div
  bind:this={container}
  class="max-h-full w-full select-none"
  style:aspect-ratio="{map.width} / {map.height}"
  role="img"
  aria-label="日本の都道府県地図"
></div>
