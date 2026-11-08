import { googleAuth } from "@hono/oauth-providers/google";
import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { sign } from "hono/jwt";
import { HTTPException } from "hono/http-exception";
import { UsersRepository } from "../db/repositories/users-repository";
import type { AppEnv } from "../factory";
import { ACCESS_TOKEN_COOKIE, type AccessTokenPayload } from "../middlewares/auth";

const ACCESS_TOKEN_MAX_AGE = 60 * 60 * 24 * 7;

export const authRoute = new Hono<AppEnv>()
  .use("/google", (c, next) =>
    (async () => {
      const result = await googleAuth({
        client_id: c.env.GOOGLE_ID,
        client_secret: c.env.GOOGLE_SECRET,
        redirect_uri: new URL("/api/auth/google", c.env.WEB_ORIGIN || c.req.url).toString(),
        scope: ["openid", "profile"],
      })(c, next);
      const response = result ?? c.res;

      // @hono/oauth-providers currently always marks its OAuth state cookie Secure.
      // Local Vite development uses HTTP, so the browser would otherwise drop it.
      if (new URL(c.req.url).protocol === "http:") {
        const headers = new Headers(response.headers);
        const setCookie = headers.get("set-cookie");
        if (setCookie?.startsWith("state=")) {
          headers.set("set-cookie", setCookie.replace(/;\s*Secure(?=;|$)/i, ""));
          return new Response(response.body, {
            status: response.status,
            statusText: response.statusText,
            headers,
          });
        }
      }
      return response;
    })(),
  )
  .get("/google", async (c) => {
    const usersRepository = new UsersRepository(c.var.db);
    const profile = c.get("user-google");
    if (!profile?.id || !profile.name) {
      throw new HTTPException(500, { message: "Googleのプロフィールを取得できませんでした" });
    }

    const user = await usersRepository.upsertByGoogleSub({
      googleSub: profile.id,
      name: profile.name,
    });

    const payload: AccessTokenPayload = {
      sub: user.id,
      exp: Math.floor(Date.now() / 1000) + ACCESS_TOKEN_MAX_AGE,
    };
    const token = await sign(payload, c.env.ACCESS_TOKEN_SECRET, "HS256");

    setCookie(c, ACCESS_TOKEN_COOKIE, token, {
      httpOnly: true,
      secure: new URL(c.req.url).protocol === "https:",
      sameSite: "Lax",
      path: "/",
      maxAge: ACCESS_TOKEN_MAX_AGE,
    });
    const targetOrigin = new URL(c.env.WEB_ORIGIN || c.req.url).origin;
    return c.html(
      `<!doctype html><meta charset="utf-8"><title>ログイン完了</title><script>window.opener?.postMessage({type:"data-guessr:login-complete"},${JSON.stringify(targetOrigin)});window.close();</script>`,
    );
  })
  .post("/logout", (c) => {
    deleteCookie(c, ACCESS_TOKEN_COOKIE, { path: "/" });
    return c.body(null, 204);
  });
