import csvUrl from "../assets/SSDSE-C-2026.csv?url";

// SSDSE-C（統計センター）: 全国・47 都道府県庁所在市の、1 世帯あたり食料の年間支出金額（円）

export type HouseholdItem = { code: string; name: string };

export type HouseholdData = {
  items: HouseholdItem[];
  national: number[];
  /** 県コード → 県庁所在市と、items と同じ並びの金額 */
  byPref: Map<number, { city: string; values: number[] }>;
};

// 1 行目は項目コード、2 行目は項目名、3 行目以降がデータ（全国、各県）。
// 列 0〜2 は地域コード・都道府県・市、列 3 は世帯人員（人）なので金額の項目から外す。
const FIRST_ITEM_COLUMN = 4;

/** 「01　穀類」のような番号つきの大分類名から番号を外す */
function cleanName(name: string): string {
  return name.replace(/^\d+\s+/u, "");
}

export function parseHouseholdCsv(text: string): HouseholdData {
  const rows = text
    .split(/\r?\n/)
    .filter((line) => line.length > 0)
    .map((line) => line.split(","));
  const [codes, names, ...data] = rows;

  const items = codes.slice(FIRST_ITEM_COLUMN).map((code, n) => ({
    code,
    name: cleanName(names[FIRST_ITEM_COLUMN + n]),
  }));

  let national: number[] = [];
  const byPref = new Map<number, { city: string; values: number[] }>();
  for (const row of data) {
    const values = row.slice(FIRST_ITEM_COLUMN).map(Number);
    // 地域コードは「R」+ 県コード 2 桁 + 市コード 3 桁。全国は R00000。
    const prefId = Number(row[0].slice(1, 3));
    if (prefId === 0) national = values;
    else byPref.set(prefId, { city: row[2], values });
  }
  return { items, national, byPref };
}

let loading: Promise<HouseholdData> | null = null;

/** CSV は Shift_JIS なので、文字に直してから読む */
export function loadHouseholdData(): Promise<HouseholdData> {
  loading ??= (async () => {
    const res = await fetch(csvUrl);
    const buf = await res.arrayBuffer();
    return parseHouseholdCsv(new TextDecoder("shift_jis").decode(buf));
  })();
  return loading;
}

/** 0 〜 n-1 をランダムな順番に並べる（Fisher–Yates） */
export function shuffledIndices(n: number, random = Math.random): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order;
}

/**
 * 項目をランダムな順番に 1 つずつ出す。全部出したら並べ直す。
 * 並べ直した直後に、直前と同じ項目が続かないようにする。
 */
export class ItemCycle {
  private order: number[];
  private pos = 0;

  constructor(
    private readonly size: number,
    private readonly random = Math.random,
  ) {
    this.order = shuffledIndices(size, random);
  }

  get current(): number {
    return this.order[this.pos];
  }

  next(): number {
    this.pos++;
    if (this.pos >= this.size) {
      const last = this.order[this.size - 1];
      this.order = shuffledIndices(this.size, this.random);
      if (this.size > 1 && this.order[0] === last) {
        [this.order[0], this.order[1]] = [this.order[1], this.order[0]];
      }
      this.pos = 0;
    }
    return this.current;
  }
}

export function formatYen(value: number): string {
  return `${Math.round(value).toLocaleString("ja-JP")}円`;
}
