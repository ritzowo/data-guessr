import { describe, expect, it } from "vitest";
import { buildPixelMap, COLORS, OKINAWA_ID, paint } from "./pixelMap";

const map = buildPixelMap();

function countCells(ids: Uint8Array, id: number): number {
  let n = 0;
  for (const v of ids) if (v === id) n++;
  return n;
}

describe("buildPixelMap", () => {
  it("47 都道府県すべてが 1 マス以上ある", () => {
    for (let id = 1; id <= 47; id++) {
      expect(countCells(map.prefIds, id), map.names.get(id)).toBeGreaterThan(0);
    }
  });

  it("小さい県（香川県）もクリックできる大きさがある", () => {
    expect(countCells(map.prefIds, 37)).toBeGreaterThanOrEqual(15);
  });

  it("沖縄インセットの枠内はどこを押しても沖縄になる", () => {
    const framed: number[] = [];
    map.frame.forEach((v, k) => v && framed.push(k));
    expect(framed.length).toBeGreaterThan(0);
    for (const k of framed) expect(map.hitIds[k]).toBe(OKINAWA_ID);
  });

  it("海のマスは当たり判定がない", () => {
    expect(map.hitIds[0]).toBe(0);
  });
});

describe("paint", () => {
  const pixels = new Uint8Array(map.width * map.height * 4);
  const tokyo = 13;

  it("海は透明、選択した県は選択色で塗られる", () => {
    paint(pixels, map, null, tokyo);
    expect(pixels[3]).toBe(0);

    const k = map.prefIds.findIndex(
      (v, i) => v === tokyo && !map.border[i] && !map.frame[i],
    );
    expect(k).toBeGreaterThanOrEqual(0);
    expect(Array.from(pixels.slice(k * 4, k * 4 + 3))).toEqual([
      ...COLORS.selected,
    ]);
  });
});
