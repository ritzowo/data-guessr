import { describe, expect, it } from "vitest";
import { formatDiff, formatPage, formatValue, unitOf } from "./format";

describe("unitOf", () => {
  it("全国比較は「単位：」から取り出す", () => {
    expect(unitOf("単位：円/年。二人以上世帯の1世帯当たり年間支出。対象：2023–2025年平均。")).toBe("円/年");
  });

  it("1つの県だけのデータは、最初の文の末尾のかっこから取り出す", () => {
    expect(unitOf("網走の流氷初日が平年より早かった日数（日）。対象：2024年1月19日")).toBe("日");
  });

  it("かっこの中の補足は落とす", () => {
    expect(unitOf("ツキノワグマ目撃件数（件、2月15日時点の速報値）。対象：2025年度")).toBe("件");
    expect(unitOf("ほしいも製造で出る残渣（約・t/年）。対象：2025年掲載の年間推計")).toBe("t/年");
  });

  it("見つからなければ空にする", () => {
    expect(unitOf("対象：2024年")).toBe("");
  });
});

describe("formatValue", () => {
  it("3桁ごとに区切り、単位を付ける", () => {
    const material = {
      name: "ぎょうざへの年間支出",
      value: 3478,
      note: "単位：円/年。対象：2023–2025年平均。",
      referenceYear: "2023–2025年平均",
      average: 1926.94,
      ratio: 1.8,
      sourceUrl: null,
    };
    expect(formatValue(material)).toBe("3,478円/年");
  });
});

describe("formatDiff", () => {
  it("平均との差を割合にする", () => {
    expect(formatDiff(1.8)).toBe("平均より+80%");
    expect(formatDiff(0.74)).toBe("平均より-26%");
    expect(formatDiff(1.001)).toBe("平均と同じ");
  });
});

describe("formatPage", () => {
  it("2桁にそろえる", () => {
    expect(formatPage(1)).toBe("01");
    expect(formatPage(12)).toBe("12");
  });
});
