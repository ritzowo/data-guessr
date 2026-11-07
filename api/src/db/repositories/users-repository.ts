import type { Database } from "..";
import { users } from "../schema";

export class UsersRepository {
  constructor(private readonly db: Database) {}

  async createUser() {
    const id = crypto.randomUUID();
    return this.db
      .insert(users)
      .values({ id })
      .returning()
      .then(([row]) => row);
  }
}
