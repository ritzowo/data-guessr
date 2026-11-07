import { describe, expect, it } from "vitest";
import { buildPixelMap, SEA } from "./pixelMap";
import { COLORS, createScreenBuffer, renderScreen } from "./screen";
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
    for (let id = 1; id <= 47; id++)
      expect(seen.has(id), map.names.get(id)).toBe(true);
  });

  it("海は画面の色、選択した県は選択色で塗られる", () => {
    const buf = createScreenBuffer();
    const tokyo = 13;
    // 東京の上で拡大しておく
    let view = fitView(map);
    const buf0 = createScreenBuffer();
    renderScreen(buf0, map, view, null, null);
    const k0 = buf0.prefIds.indexOf(tokyo);
    view = zoomAt(view, 4, k0 % W, Math.floor(k0 / W), map);

    renderScreen(buf, map, view, null, tokyo);
    const sea = buf.prefIds.indexOf(SEA);
    expect(colorAt(buf.pixels, sea)).toEqual([...COLORS.screen]);

    const filled = buf.prefIds.findIndex(
      (v, k) =>
        v === tokyo &&
        buf.prefIds[k - 1] === tokyo &&
        buf.prefIds[k - W] === tokyo,
    );
    expect(filled).toBeGreaterThan(0);
    expect(colorAt(buf.pixels, filled)).toEqual([...COLORS.selected]);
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
          const differs =
            (left !== SEA && left !== id) || (top !== SEA && top !== id);
          const painted =
            colorAt(buf.pixels, k).join() === COLORS.border.join();
          if (painted) borders++;
          if (painted !== differs) mismatches++;
        }
      }
      expect(borders, `factor ${factor}`).toBeGreaterThan(0);
      expect(mismatches, `factor ${factor}`).toBe(0);
    }
  });
});
