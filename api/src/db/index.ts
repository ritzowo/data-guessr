import { drizzle } from "drizzle-orm/d1";
import { relations } from "./relations";

export const createDB = (d1: D1Database) => drizzle(d1, { relations });

export type Database = ReturnType<typeof createDB>;
