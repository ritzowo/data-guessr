import type { Material } from "shared";

// 単位は補足の文章の中にしかないので、「単位：〜。」か、最初の文の末尾の「（〜）」から取り出す
export const unitOf = (note: string) => {
  const unit = note.match(/単位：([^。]+)/)?.[1] ?? note.match(/（([^）]*)）。/)?.[1];
  // 「件、2月15日時点の速報値」「約・t/年」のような補足は、単位の部分だけにする
  return unit?.split("、")[0].replace(/^約・/, "") ?? "";
};

export const formatValue = (material: Material) =>
  `${material.value.toLocaleString("ja-JP", { maximumFractionDigits: 2 })}${unitOf(material.note)}`;

// 平均に対する倍率を、平均との差の割合にする（1.8 → 平均より+80%）
export const formatDiff = (ratio: number) => {
  const percent = Math.round((ratio - 1) * 100);
  if (percent === 0) return "平均と同じ";
  return `平均より${percent > 0 ? "+" : ""}${percent}%`;
};

export const formatPage = (page: number) => String(page).padStart(2, "0");
