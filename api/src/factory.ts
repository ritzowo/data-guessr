import { createFactory } from "hono/factory";
import { createDB, type Database } from "./db";

export interface AppEnv {
  Bindings: { DB: D1Database };
  Variables: { db: Database };
}

export const factory = createFactory<AppEnv>({
  initApp: (app) => {
    app.use(async (c, next) => {
      c.set("db", createDB(c.env.DB));
      await next();
    });
  },
});
