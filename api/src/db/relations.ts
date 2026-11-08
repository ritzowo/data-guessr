import { defineRelations } from "drizzle-orm";
import * as schema from "./schema";

export const relations = defineRelations(schema, (r) => ({
  users: {
    rooms: r.many.rooms(),
  },
  rooms: {
    owner: r.one.users({
      from: r.rooms.ownerId,
      to: r.users.id,
      optional: false,
    }),
  },
  datasets: {
    values: r.many.datasetValues(),
  },
  datasetValues: {
    dataset: r.one.datasets({
      from: r.datasetValues.datasetId,
      to: r.datasets.id,
      optional: false,
    }),
  },
}));
