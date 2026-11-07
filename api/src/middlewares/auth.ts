import { createMiddleware } from "hono/factory";
import { jwt, type JwtVariables } from "hono/jwt";
import type { AppEnv } from "../factory";

export const ACCESS_TOKEN_COOKIE = "access_token";

export type AccessTokenPayload = {
  sub: string;
  exp: number;
};

export const authMiddleware = createMiddleware<{
  Bindings: AppEnv["Bindings"];
  Variables: JwtVariables<AccessTokenPayload> & { userId: string };
}>((c, next) => {
  const verifyAccessToken = jwt({
    secret: c.env.ACCESS_TOKEN_SECRET,
    alg: "HS256",
    cookie: ACCESS_TOKEN_COOKIE,
  });

  return verifyAccessToken(c, async () => {
    c.set("userId", c.var.jwtPayload.sub);
    await next();
  });
});
