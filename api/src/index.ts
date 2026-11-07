import { factory } from "./factory";
import { usersRoute } from "./routes/users";

const app = factory
  .createApp()
  .basePath("/api")
  .get("/health", (c) => c.text("ok"))
  .route("/users", usersRoute);

export type AppType = typeof app;

export default app;
