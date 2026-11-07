import { zValidator } from "@hono/zod-validator";
import { createInsertSchema } from "drizzle-orm/zod";
import { Hono } from "hono";
import { UsersRepository } from "../db/repositories/users-repository";
import { users } from "../db/schema";
import type { AppEnv } from "../factory";

const createUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
});

export const usersRoute = new Hono<AppEnv>().post(
  "/",
  zValidator("json", createUserSchema),
  async (c) => {
    const repo = new UsersRepository(c.var.db);
    const user = await repo.createUser();
    return c.json(user, 201);
  },
);
