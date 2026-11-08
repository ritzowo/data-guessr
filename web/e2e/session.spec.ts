// GameSessionを本物のブラウザで動かし、実際のAPIにつないで確かめる
//   E2E_USER_ID: ローカルのD1にいるユーザーのid（自分のアカウントなら /api/users/me のid）
import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";

const USER_ID = process.env.E2E_USER_ID ?? "";
test.skip(!USER_ID, "E2E_USER_ID がないので飛ばす");

// ログインの代わりに、ローカルの秘密鍵でアクセストークンを作る
const signAccessToken = (userId: string) => {
  const secret = readFileSync("../api/.dev.vars", "utf8").match(/^ACCESS_TOKEN_SECRET=["']?([^"'\n]+)/m)?.[1];
  if (!secret) throw new Error("api/.dev.vars に ACCESS_TOKEN_SECRET がない");
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const body = `${encode({ alg: "HS256", typ: "JWT" })}.${encode({ sub: userId, exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  return `${body}.${createHmac("sha256", secret).update(body).digest("base64url")}`;
};

test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "access_token", value: signAccessToken(USER_ID), url: baseURL! }]);
});

// UIができるまでは、ページの中でGameSessionを読み込んで操作する
const openSession = async (page: Page) => {
  // 起動直後のviteは依存関係をまとめた後にページを読み直すので、落ち着くまで待つ
  await page.goto("/", { waitUntil: "networkidle" });
  await page.evaluate(async (userId) => {
    const path = "/src/lib/game/session.svelte.ts";
    const { GameSession } = await import(/* @vite-ignore */ path);
    (globalThis as any).session = new GameSession(userId);
  }, USER_ID);
};

const call = (page: Page, method: string, ...args: unknown[]) =>
  page.evaluate(([method, args]) => (globalThis as any).session[method](...args), [method, args] as const);

// テストから見たいところだけを取り出す
const read = (page: Page) =>
  page.evaluate(() => {
    const session = (globalThis as any).session;
    const game = session.game;
    return {
      roomId: session.roomId as string | null,
      connection: session.connection.status as string,
      pending: session.pending as string | null,
      lastError: (session.lastError?.code ?? null) as string | null,
      phase: (game?.phase ?? null) as string | null,
      roundNumber: (game?.round?.roundNumber ?? null) as number | null,
      materials: (game?.round?.materials?.length ?? 0) as number,
      materialCount: (game?.round?.materialCount ?? 0) as number,
    };
  });

// 待ちきれなかったときに、そのときの状態が失敗のメッセージに出るようにする
const waitFor = (page: Page, check: (state: Awaited<ReturnType<typeof read>>) => boolean) =>
  expect
    .poll(
      async () => {
        const state = await read(page);
        return check(state) || state;
      },
      { timeout: 10_000 },
    )
    .toBe(true);

test("ルームを作って、最後まで遊べる", async ({ page }) => {
  await openSession(page);
  await call(page, "createRoom");
  await waitFor(page, (s) => s.connection === "open" && s.phase === "playing" && s.materials === 1);

  // 返事を待っている間は、次の操作を送らない
  expect(await call(page, "openMaterial")).toBe(true);
  expect(await call(page, "openMaterial")).toBe(false);

  for (let roundNumber = 1; ; roundNumber++) {
    await waitFor(page, (s) => s.phase === "playing" && s.roundNumber === roundNumber && s.pending === null);
    const { materialCount } = await read(page);
    while ((await read(page)).materials < materialCount) {
      await call(page, "openMaterial");
      await waitFor(page, (s) => s.pending === null);
    }
    await call(page, "openMaterial");
    // 前のラウンドのエラーが残っているので、返事が届いてから確かめる
    await waitFor(page, (s) => s.pending === null && s.lastError === "no_more_materials");

    await call(page, "answer", 13);
    await waitFor(page, (s) => s.phase === "revealed");
    await call(page, "nextRound");
    await waitFor(page, (s) => s.phase === "finished" || (s.phase === "playing" && s.materials === 1));
    if ((await read(page)).phase === "finished") break;
  }
});

test("ページを読み直しても、続きから遊べる", async ({ page }) => {
  await openSession(page);
  await call(page, "createRoom");
  await waitFor(page, (s) => s.materials === 1);
  await call(page, "openMaterial");
  await waitFor(page, (s) => s.materials === 2);
  const { roomId } = await read(page);

  await page.reload();
  await openSession(page);
  const savedRoomId = await page.evaluate(() => (globalThis as any).session.constructor.savedRoomId());
  expect(savedRoomId).toBe(roomId);

  await call(page, "join", savedRoomId);
  await waitFor(page, (s) => s.connection === "open" && s.phase === "playing" && s.materials === 2);
});

test("接続が切れても、自動でつなぎ直して続きから遊べる", async ({ page }) => {
  // 接続ごとに実際のサーバーへ中継し、テストから切れるようにする
  const routes: WebSocketRoute[] = [];
  await page.routeWebSocket(/\/api\/rooms\/[^/]+\/ws$/, (ws) => {
    routes.push(ws);
    ws.connectToServer();
  });

  await openSession(page);
  await call(page, "createRoom");
  await waitFor(page, (s) => s.materials === 1);
  await call(page, "openMaterial");
  await waitFor(page, (s) => s.materials === 2);

  // 予期しない切断の代わりに、アプリ用のコードで閉じる
  await routes[0].close({ code: 4000 });
  await expect.poll(() => routes.length, { timeout: 10_000 }).toBe(2);
  await waitFor(page, (s) => s.connection === "open" && s.phase === "playing" && s.materials === 2);
});
