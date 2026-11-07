/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  formatYen,
  ItemCycle,
  parseHouseholdCsv,
  shuffledIndices,
} from "./householdData";

const csv = new TextDecoder("shift_jis").decode(
  readFileSync(new URL("../assets/SSDSE-C-2026.csv", import.meta.url)),
);

describe("parseHouseholdCsv", () => {
  const data = parseHouseholdCsv(csv);

  it("47 都道府県と全国の値を読む", () => {
    expect(data.byPref.size).toBe(47);
    for (let id = 1; id <= 47; id++) expect(data.byPref.has(id)).toBe(true);
    expect(data.national.length).toBe(data.items.length);
  });

  it("世帯人員は外し、食料合計と大分類は含める", () => {
    const names = data.items.map((i) => i.name);
    expect(names).not.toContain("世帯人員");
    expect(names[0]).toBe("食料（合計）");
    expect(names).toContain("穀類");
    expect(names).toContain("まぐろ");
    expect(data.items.length).toBe(225);
  });

  it("県庁所在市と金額を県コードで引ける", () => {
    const hokkaido = data.byPref.get(1)!;
    expect(hokkaido.city).toBe("札幌市");
    expect(hokkaido.values.length).toBe(data.items.length);
    expect(hokkaido.values.every(Number.isFinite)).toBe(true);
    expect(data.byPref.get(47)!.city).toBe("那覇市");
  });
});

describe("shuffledIndices", () => {
  it("0 〜 n-1 をちょうど 1 回ずつ含む", () => {
    const order = shuffledIndices(50);
    expect([...order].sort((a, b) => a - b)).toEqual(
      Array.from({ length: 50 }, (_, i) => i),
    );
  });
});

describe("ItemCycle", () => {
  it("全部出すまで同じ項目は出ず、並べ直しても直前の項目は続かない", () => {
    const cycle = new ItemCycle(5);
    const seen = [cycle.current];
    for (let i = 0; i < 4; i++) seen.push(cycle.next());
    expect(new Set(seen).size).toBe(5);

    for (let round = 0; round < 100; round++) {
      for (let i = 0; i < 4; i++) cycle.next();
      const last = cycle.current;
      expect(cycle.next()).not.toBe(last);
    }
  });
});

describe("formatYen", () => {
  it("3 桁ごとにカンマを入れ、円をつける", () => {
    expect(formatYen(1085539)).toBe("1,085,539円");
    expect(formatYen(980)).toBe("980円");
  });
});
