import type { Database } from "..";
import { users } from "../schema";

export class UsersRepository {
  constructor(private readonly db: Database) {}

  async upsertByGoogleSub(profile: { googleSub: string; name: string }) {
    const { googleSub, name } = profile;
    return this.db
      .insert(users)
      .values({ googleSub, name })
      .onConflictDoUpdate({ target: users.googleSub, set: { name } })
      .returning()
      .then(([row]) => row);
  }

  async findById(id: string) {
    return this.db.query.users.findFirst({ where: { id } });
  }
}
