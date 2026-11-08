// data/のCSVから、datasetsとdataset_valuesを入れ直すSQLを標準出力に書き出す
import { readFileSync } from "node:fs";

const parseCsv = (text: string) => {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows.slice(1);
};

const quote = (value: string | number | null) =>
  value === null ? "NULL" : typeof value === "number" ? String(value) : `'${value.replaceAll("'", "''")}'`;
const toNumber = (value: string) => Number(value.replaceAll(",", ""));

const materials = parseCsv(readFileSync(new URL("../data/materials.csv", import.meta.url), "utf8"));
const sources = parseCsv(readFileSync(new URL("../data/sources.csv", import.meta.url), "utf8"));

// 出典の表とは、全国比較は名前の先頭、1つの県だけのデータは補足の先頭で対応づける
const findSource = (name: string, note: string, isNational: boolean) => {
  const source = isNational
    ? sources.find((row) => row[3] && row[0].startsWith(name))
    : sources.find((row) => !row[3] && row[17] && note.startsWith(row[17]));
  if (!source) throw new Error(`出典が見つからない: ${name}`);
  return { average: isNational ? toNumber(source[3]) : null, sourceUrl: source[19] || source[1] || null };
};

const statements = ["DELETE FROM dataset_values;", "DELETE FROM datasets;"];
const datasetIds = new Map<string, string>();

for (const [, code, name, value, ratio, note] of materials) {
  let datasetId = datasetIds.get(name);
  if (!datasetId) {
    datasetId = crypto.randomUUID();
    datasetIds.set(name, datasetId);
    const { average, sourceUrl } = findSource(name, note, ratio !== "");
    const referenceYear = note.match(/対象：([^。]+)/)?.[1];
    if (!referenceYear) throw new Error(`期間が見つからない: ${name}`);
    const columns = [datasetId, name, note, referenceYear, average, sourceUrl].map(quote).join(", ");
    statements.push(
      `INSERT INTO datasets (id, name, note, reference_year, average, source_url, created_at) VALUES (${columns}, unixepoch());`,
    );
  }
  statements.push(
    `INSERT INTO dataset_values (dataset_id, prefecture_id, value) VALUES (${quote(datasetId)}, ${Number(code)}, ${toNumber(value)});`,
  );
}

console.log(statements.join("\n"));
