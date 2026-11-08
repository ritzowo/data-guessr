import { sql } from "drizzle-orm";
import { check, index, integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const users = sqliteTable("users", {
  id: text("id")
    .primaryKey()
    .notNull()
    .$defaultFn(() => crypto.randomUUID()),
  googleSub: text("google_sub").notNull().unique(),
  name: text("name").notNull(),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const rooms = sqliteTable(
  "rooms",
  {
    id: text("id")
      .primaryKey()
      .notNull()
      .$defaultFn(() => crypto.randomUUID()),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id),
    mode: text("mode", { enum: ["solo"] }).notNull(),
    status: text("status", { enum: ["active", "finished"] })
      .notNull()
      .default("active"),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .$defaultFn(() => new Date()),
  },
  (t) => [index("rooms_owner_id_idx").on(t.ownerId)],
);

export const datasets = sqliteTable("datasets", {
  id: text("id")
    .primaryKey()
    .notNull()
    .$defaultFn(() => crypto.randomUUID()),
  name: text("name").notNull().unique(),
  note: text("note").notNull(),
  referenceYear: text("reference_year").notNull(),
  // 47都道府県の単純平均。1つの県にしかないデータはnull
  average: real("average"),
  sourceUrl: text("source_url"),
  createdAt: integer("created_at", { mode: "timestamp" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const datasetValues = sqliteTable(
  "dataset_values",
  {
    datasetId: text("dataset_id")
      .notNull()
      .references(() => datasets.id),
    prefectureId: integer("prefecture_id").notNull(),
    value: real("value").notNull(),
    // TODO: 上位・ワーストのデータを後半に出すときに使う
    rank: integer("rank"),
  },
  (t) => [
    primaryKey({ columns: [t.datasetId, t.prefectureId] }),
    check("dataset_values_prefecture_id_check", sql`${t.prefectureId} BETWEEN 1 AND 47`),
    index("dataset_values_prefecture_id_rank_idx").on(t.prefectureId, t.rank),
  ],
);
