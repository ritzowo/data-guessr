import { eq } from "drizzle-orm";
import type { Database } from "..";
import { rooms } from "../schema";

export class RoomsRepository {
  constructor(private readonly db: Database) {}

  async create(room: Pick<typeof rooms.$inferInsert, "ownerId" | "mode">) {
    return this.db
      .insert(rooms)
      .values(room)
      .returning()
      .then(([row]) => row);
  }

  async findById(id: string) {
    return this.db.query.rooms.findFirst({ where: { id } });
  }

  async finish(id: string) {
    await this.db.update(rooms).set({ status: "finished" }).where(eq(rooms.id, id));
  }
}
