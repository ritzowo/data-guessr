import { describe, expect, it } from "vitest";
import { buildPixelMap, OKINAWA_ID, SEA } from "./pixelMap";

const map = buildPixelMap();

function countCells(ids: Uint8Array, id: number): number {
  let n = 0;
  for (const v of ids) if (v === id) n++;
  return n;
}

describe("buildPixelMap", () => {
  it("47 都道府県すべてにマスがある", () => {
    for (let id = 1; id <= 47; id++) {
      expect(countCells(map.prefIds, id), map.names.get(id)).toBeGreaterThan(0);
    }
  });

  it("小さい県（香川県）も拡大すれば選べる大きさがある", () => {
    expect(countCells(map.prefIds, 37)).toBeGreaterThanOrEqual(300);
  });

  it("沖縄インセットの枠内はどこを押しても沖縄になる", () => {
    const { frame, width } = map;
    for (
      let j = Math.ceil(frame.y);
      j < Math.floor(frame.y + frame.height);
      j++
    ) {
      for (
        let i = Math.ceil(frame.x);
        i < Math.floor(frame.x + frame.width);
        i++
      ) {
        expect(map.hitIds[j * width + i]).toBe(OKINAWA_ID);
      }
    }
  });

  it("沖縄本島は枠の中に描かれ、本土は枠の中に描かれない", () => {
    const { frame, width } = map;
    const inside = new Set<number>();
    for (
      let j = Math.ceil(frame.y);
      j < Math.floor(frame.y + frame.height);
      j++
    ) {
      for (
        let i = Math.ceil(frame.x);
        i < Math.floor(frame.x + frame.width);
        i++
      ) {
        inside.add(map.prefIds[j * width + i]);
      }
    }
    expect([...inside].sort()).toEqual([SEA, OKINAWA_ID]);
  });

  it("海のマスは当たり判定がない", () => {
    expect(map.hitIds[map.width * map.height - 1]).toBe(SEA);
  });
});
