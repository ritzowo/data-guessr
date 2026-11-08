import { describe, expect, it } from "vitest";
import { buildPixelMap, SEA } from "./pixelMap";
import { COLORS, createScreenBuffer, renderScreen, SCREEN_GRID_SIZE } from "./screen";
import { fitView, SCREEN_HEIGHT, SCREEN_WIDTH, zoomAt } from "./viewport";

const map = buildPixelMap();
const W = SCREEN_WIDTH;

function colorAt(pixels: Uint8Array, k: number) {
  return Array.from(pixels.slice(k * 4, k * 4 + 3));
}

describe("renderScreen", () => {
  it("全体表示で 47 都道府県すべてが画面に映る", () => {
    const buf = createScreenBuffer();
    renderScreen(buf, map, fitView(map), null, null);
    const seen = new Set(buf.prefIds);
    for (let id = 1; id <= 47; id++) expect(seen.has(id), map.names.get(id)).toBe(true);
  });

  it("海の背景に地図座標と連動するグリッドを描く", () => {
    const buf = createScreenBuffer();
    const view = fitView(map);
    renderScreen(buf, map, view, null, null);

    const grid = buf.prefIds.findIndex((id, k) => {
      if (id !== SEA) return false;
      const sx = k % W;
      const sy = Math.floor(k / W);
      const mx = view.cx + (sx + 0.5 - W / 2) / view.scale;
      const my = view.cy + (sy + 0.5 - SCREEN_HEIGHT / 2) / view.scale;
      const width = 0.55 / view.scale;
      return (
        Math.abs(mx - Math.round(mx / SCREEN_GRID_SIZE) * SCREEN_GRID_SIZE) <= width ||
        Math.abs(my - Math.round(my / SCREEN_GRID_SIZE) * SCREEN_GRID_SIZE) <= width
      );
    });
    expect(grid).toBeGreaterThanOrEqual(0);
    expect(colorAt(buf.pixels, grid)).toEqual([...COLORS.grid]);
  });

  it("選択した県は選択色で塗られ、blink の位相では画面色に反転する", () => {
    const buf = createScreenBuffer();
    const tokyo = 13;
    // 東京の上で拡大しておく
    let view = fitView(map);
    const buf0 = createScreenBuffer();
    renderScreen(buf0, map, view, null, null);
    const k0 = buf0.prefIds.indexOf(tokyo);
    view = zoomAt(view, 4, k0 % W, Math.floor(k0 / W), map);

    renderScreen(buf, map, view, null, tokyo);
    const filled = buf.prefIds.findIndex(
      (v, k) => v === tokyo && buf.prefIds[k - 1] === tokyo && buf.prefIds[k - W] === tokyo,
    );
    expect(filled).toBeGreaterThan(0);
    expect(colorAt(buf.pixels, filled)).toEqual([...COLORS.selected]);

    // blink の位相では画面色に反転して明滅する
    renderScreen(buf, map, view, null, tokyo, true);
    const sx = filled % W;
    const sy = Math.floor(filled / W);
    const mapX = view.cx + (sx + 0.5 - W / 2) / view.scale;
    const mapY = view.cy + (sy + 0.5 - SCREEN_HEIGHT / 2) / view.scale;
    const lineWidth = 0.55 / view.scale;
    const onGrid =
      Math.abs(mapX - Math.round(mapX / SCREEN_GRID_SIZE) * SCREEN_GRID_SIZE) <= lineWidth ||
      Math.abs(mapY - Math.round(mapY / SCREEN_GRID_SIZE) * SCREEN_GRID_SIZE) <= lineWidth;
    const background = onGrid ? COLORS.grid : COLORS.screen;
    expect(colorAt(buf.pixels, filled)).toEqual([...background]);
  });

  it("県境は画面の画素で描かれ、拡大しても太くならない", () => {
    for (const factor of [1, 3, 6]) {
      const buf = createScreenBuffer();
      const view = zoomAt(fitView(map), factor, W / 2, SCREEN_HEIGHT / 2, map);
      renderScreen(buf, map, view, null, null);
      let mismatches = 0;
      let borders = 0;
      for (let sy = 1; sy < SCREEN_HEIGHT; sy++) {
        for (let sx = 1; sx < W; sx++) {
          const k = sy * W + sx;
          const id = buf.prefIds[k];
          if (id === SEA) continue;
          const left = buf.prefIds[k - 1];
          const top = buf.prefIds[k - W];
          const differs = (left !== SEA && left !== id) || (top !== SEA && top !== id);
          const painted = colorAt(buf.pixels, k).join() === COLORS.border.join();
          if (painted) borders++;
          if (painted !== differs) mismatches++;
        }
      }
      expect(borders, `factor ${factor}`).toBeGreaterThan(0);
      expect(mismatches, `factor ${factor}`).toBe(0);
    }
  });
});
