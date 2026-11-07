import { describe, expect, it } from "vitest";
import { binarize, wrapText } from "./pixelText";

// 全角 8 ドット、半角 4 ドットとして測る
const measure = (ch: string) => (/[\x20-\x7e]/.test(ch) ? 4 : 8);

describe("wrapText", () => {
  it("幅を超える前で折り返す", () => {
    expect(wrapText("あいうえおかきくけこ", 64, measure)).toEqual([
      "あいうえおかきく",
      "けこ",
    ]);
  });

  it("半角は全角の半分の幅として詰める", () => {
    expect(wrapText("AB人口", 16, measure)).toEqual(["AB人", "口"]);
  });

  it("改行で段落を分け、空の段落は空行として残す", () => {
    expect(wrapText("東京都\n\n人口", 64, measure)).toEqual([
      "東京都",
      "",
      "人口",
    ]);
  });

  it("1 文字が幅より大きくても無限に空行を作らない", () => {
    expect(wrapText("あい", 4, measure)).toEqual(["あ", "い"]);
  });
});

describe("binarize", () => {
  it("濃さ 128 以上は文字色、それ未満は透明にする", () => {
    const src = new Uint8ClampedArray([
      0, 0, 0, 200, 0, 0, 0, 127, 0, 0, 0, 128, 0, 0, 0, 0,
    ]);
    const out = new Uint8Array(src.length);
    binarize(src, out, [10, 20, 30]);
    expect([out[3], out[7], out[11], out[15]]).toEqual([255, 0, 255, 0]);
    expect(Array.from(out.slice(0, 3))).toEqual([10, 20, 30]);
  });
});
