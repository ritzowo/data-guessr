import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { UsersRepository } from "../db/repositories/users-repository";
import type { AppEnv } from "../factory";
import { authMiddleware } from "../middlewares/auth";

export const usersRoute = new Hono<AppEnv>().use(authMiddleware).get("/me", async (c) => {
  const usersRepository = new UsersRepository(c.var.db);

  const user = await usersRepository.findById(c.var.userId);
  if (!user) throw new HTTPException(404, { message: "user not found" });
  return c.json(user);
});
