import type { Material } from "shared";
import type { Database } from "..";

export class DatasetsRepository {
  constructor(private readonly db: Database) {}

  // その県の値を、出題する資料の形に整えて返す
  async findMaterialsByPrefectureId(prefectureId: number): Promise<Material[]> {
    const rows = await this.db.query.datasetValues.findMany({
      where: { prefectureId },
      with: { dataset: true },
    });
    return rows.map(({ value, dataset }) => ({
      name: dataset.name,
      value,
      note: dataset.note,
      referenceYear: dataset.referenceYear,
      average: dataset.average,
      ratio: dataset.average === null ? null : value / dataset.average,
      sourceUrl: dataset.sourceUrl,
    }));
  }
}
