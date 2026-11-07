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
}));
