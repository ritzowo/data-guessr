import { describe, expect, it } from "vitest";
import {
  clampView,
  fitView,
  panBy,
  scaleRange,
  screenToMap,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  zoomAt,
} from "./viewport";

const map = { width: 800, height: 911 };

describe("scaleRange", () => {
  it("最小は全体が画面に収まる倍率、最大は 1 マス＝1 画素", () => {
    const { min, max } = scaleRange(map);
    expect(map.width * min).toBeLessThanOrEqual(SCREEN_WIDTH);
    expect(map.height * min).toBeCloseTo(SCREEN_HEIGHT, 5);
    expect(max).toBe(1);
  });
});

describe("fitView", () => {
  it("地図の中心が画面の中心に来る", () => {
    const v = fitView(map);
    const c = screenToMap(v, SCREEN_WIDTH / 2, SCREEN_HEIGHT / 2);
    expect(c.x).toBeCloseTo(map.width / 2);
    expect(c.y).toBeCloseTo(map.height / 2);
  });
});

describe("zoomAt", () => {
  it("カーソルの下の地図上の点は拡大・縮小しても動かない", () => {
    const v0 = fitView(map);
    const sx = 140;
    const sy = 40;
    const before = screenToMap(v0, sx, sy);
    const v1 = zoomAt(v0, 1.25 ** 4, sx, sy, map);
    const after = screenToMap(v1, sx, sy);
    expect(v1.scale).toBeCloseTo(v0.scale * 1.25 ** 4);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);

    const v2 = zoomAt(v1, 1 / 1.25, sx, sy, map);
    expect(screenToMap(v2, sx, sy).x).toBeCloseTo(before.x);
  });

  it("倍率は最小と最大の間に収まる", () => {
    const v0 = fitView(map);
    const { min, max } = scaleRange(map);
    expect(zoomAt(v0, 1000, 98, 75, map).scale).toBe(max);
    expect(zoomAt(v0, 0.001, 98, 75, map).scale).toBe(min);
  });
});

describe("panBy / clampView", () => {
  it("ドラッグした分だけ地図が動く", () => {
    const v0 = { cx: 400, cy: 400, scale: 0.5 };
    const v1 = panBy(v0, 10, -20, map);
    expect(v1.cx).toBeCloseTo(380);
    expect(v1.cy).toBeCloseTo(440);
  });

  it("拡大中は画面の 3/4 以上が地図と重なる範囲までしか動かせない", () => {
    const scale = 1;
    const v = clampView({ cx: -500, cy: 5000, scale }, map);
    const left = v.cx - SCREEN_WIDTH / 2 / scale;
    const bottom = v.cy + SCREEN_HEIGHT / 2 / scale;
    // 左へ: 画面の左 1/4 だけが地図の外に出る
    expect(-left).toBeCloseTo(SCREEN_WIDTH / 4);
    // 下へ: 画面の下 1/4 だけが地図の外に出る
    expect(bottom - map.height).toBeCloseTo(SCREEN_HEIGHT / 4);
  });
});
