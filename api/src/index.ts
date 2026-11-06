import { Hono } from "hono";

const app = new Hono().basePath("/api");

app.get("/health", (c) => {
  return c.text("ok");
});

export default app;
