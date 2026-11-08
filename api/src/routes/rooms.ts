import { zValidator } from "@hono/zod-validator";
import { exports } from "cloudflare:workers";
import { createInsertSchema } from "drizzle-orm/zod";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { RoomsRepository } from "../db/repositories/rooms-repository";
import { rooms } from "../db/schema";
import type { AppEnv } from "../factory";
import { forwardWithUser } from "../libs/forward";
import { authMiddleware } from "../middlewares/auth";

const createRoomSchema = createInsertSchema(rooms).pick({ mode: true });
const roomParamSchema = z.object({ id: z.uuid() });

export const roomsRoute = new Hono<AppEnv>()
  .use(authMiddleware)
  .post("/", zValidator("json", createRoomSchema), async (c) => {
    const body = c.req.valid("json");
    const roomsRepository = new RoomsRepository(c.var.db);

    const room = await roomsRepository.create({
      ownerId: c.var.userId,
      mode: body.mode,
    });

    // ルームのDOを初期化し、持ち主を渡す
    await exports.Room.getByName(room.id).init(room.ownerId);
    return c.json({ id: room.id }, 201);
  })
  .get("/:id/ws", zValidator("param", roomParamSchema), async (c) => {
    if (c.req.header("Upgrade") !== "websocket") {
      throw new HTTPException(426, { message: "Expected Upgrade: websocket" });
    }
    const { id } = c.req.valid("param");
    const roomsRepository = new RoomsRepository(c.var.db);

    const room = await roomsRepository.findById(id);

    if (!room || room.ownerId !== c.var.userId) throw new HTTPException(404, { message: "room not found" });
    if (room.status !== "active") throw new HTTPException(409, { message: "room is not active" });

    return forwardWithUser(exports.Room.getByName(room.id), c.req.raw, c.var.userId);
  });
