import { factory } from "./factory";
import { HTTPException } from "hono/http-exception";
import { authRoute } from "./routes/auth";
import { roomsRoute } from "./routes/rooms";
import { usersRoute } from "./routes/users";

const app = factory
  .createApp()
  .basePath("/api")
  .get("/health", (c) => c.text("ok"))
  .route("/auth", authRoute)
  .route("/users", usersRoute)
  .route("/rooms", roomsRoute);

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ message: err.message }, err.status);
  }

  console.error("Unhandled Error:", err);
  return c.json({ message: "Internal Server Error" }, 500);
});

export type AppType = typeof app;
export { Room } from "./durable-objects/room";
export default app;
