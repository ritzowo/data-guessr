import { describe, expect, it } from "vitest";
import {
  clampView,
  fitView,
  toCell,
  zoomAt,
  zoomRange,
  type Rect,
} from "./viewport";

const screen: Rect = { x: 100, y: 50, width: 392, height: 300 };
const MAP_W = 160;
const MAP_H = 184;
const DPR = 2;

describe("zoomRange", () => {
  it("最小は全体が収まる整数倍、最大はその 8 倍", () => {
    // 高さで決まる: floor(300 * 2 / 184) = 3
    expect(zoomRange(screen, MAP_W, MAP_H, DPR)).toEqual({ min: 3, max: 24 });
  });
});

describe("fitView", () => {
  it("全体が収まる倍率で画面の中央に置く", () => {
    const v = fitView(screen, MAP_W, MAP_H, DPR);
    const w = (MAP_W * v.zoom) / DPR;
    const h = (MAP_H * v.zoom) / DPR;
    expect(v.zoom).toBe(3);
    expect(v.x + w / 2).toBeCloseTo(screen.x + screen.width / 2, 0);
    expect(v.y + h / 2).toBeCloseTo(screen.y + screen.height / 2, 0);
  });
});

describe("zoomAt", () => {
  it("カーソルの下の地図上の点が拡大後も同じ位置にある", () => {
    const v0 = fitView(screen, MAP_W, MAP_H, DPR);
    const ax = screen.x + 200;
    const ay = screen.y + 150;
    const before = toCell(v0, ax, ay, MAP_W, MAP_H, DPR)!;
    const v1 = zoomAt(v0, v0.zoom + 3, ax, ay, screen, MAP_W, MAP_H, DPR);
    const after = toCell(v1, ax, ay, MAP_W, MAP_H, DPR)!;
    expect(v1.zoom).toBe(6);
    expect(Math.abs(after.gx - before.gx)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.gy - before.gy)).toBeLessThanOrEqual(1);
  });

  it("地図が画面より狭い段階でも、カーソルの下の点が動かない", () => {
    const v0 = fitView(screen, MAP_W, MAP_H, DPR);
    const ax = v0.x + 100;
    const ay = v0.y + 100;
    const before = toCell(v0, ax, ay, MAP_W, MAP_H, DPR)!;
    const v1 = zoomAt(v0, v0.zoom + 1, ax, ay, screen, MAP_W, MAP_H, DPR);
    // zoom 4 の地図の幅 (320) は画面の幅 (392) より狭い
    expect((MAP_W * v1.zoom) / DPR).toBeLessThan(screen.width);
    const after = toCell(v1, ax, ay, MAP_W, MAP_H, DPR)!;
    expect(Math.abs(after.gx - before.gx)).toBeLessThanOrEqual(1);
    expect(Math.abs(after.gy - before.gy)).toBeLessThanOrEqual(1);
  });

  it("範囲外の倍率は最小・最大に丸める", () => {
    const v0 = fitView(screen, MAP_W, MAP_H, DPR);
    expect(zoomAt(v0, 999, 0, 0, screen, MAP_W, MAP_H, DPR).zoom).toBe(24);
    expect(zoomAt(v0, 0, 0, 0, screen, MAP_W, MAP_H, DPR).zoom).toBe(3);
  });
});

describe("clampView", () => {
  it("地図が画面から外れるほどは動かせない（重なりが 1/4 残る）", () => {
    const v = clampView(
      { zoom: 12, x: 10_000, y: -10_000 },
      screen,
      MAP_W,
      MAP_H,
      DPR,
    );
    const h = (MAP_H * 12) / DPR;
    expect(v.x).toBe(screen.x + screen.width * 0.75);
    expect(v.y + h).toBe(screen.y + screen.height * 0.25);
  });

  it("位置はデバイスピクセルに揃う", () => {
    const v = clampView(
      { zoom: 12, x: 33.3, y: 77.7 },
      screen,
      MAP_W,
      MAP_H,
      DPR,
    );
    expect((v.x * DPR) % 1).toBe(0);
    expect((v.y * DPR) % 1).toBe(0);
  });
});
