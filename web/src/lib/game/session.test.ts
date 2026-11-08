import type { ServerMessage } from "shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_RECONNECT_ATTEMPTS } from "./reconnect";
import { GameSession } from "./session.svelte";

// サーバーの代わりに、テストから開く・届く・切れるを起こせるWebSocket
class FakeWebSocket extends EventTarget {
  static readonly OPEN = 1;
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  sent: unknown[] = [];

  constructor(readonly url: string) {
    super();
    FakeWebSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close(code = 1000) {
    this.readyState = 3;
    // CloseEventはNode 23からなので、CIのNode 22でも動くようにcodeを付けたEventにする
    this.dispatchEvent(Object.assign(new Event("close"), { code }));
  }
  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.dispatchEvent(new Event("open"));
  }
  receive(message: ServerMessage) {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(message) }));
  }
}

const latest = () => FakeWebSocket.instances.at(-1)!;
const storage = new Map<string, string>();

beforeEach(() => {
  FakeWebSocket.instances = [];
  storage.clear();
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeWebSocket);
  vi.stubGlobal("location", { protocol: "https:", host: "example.test" });
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const roundStart: ServerMessage = { type: "roundStart", roundNumber: 1, totalRounds: 5, materialCount: 7 };

describe("GameSession", () => {
  it("ルームを作ると、そのルームにwssでつなぎ、ルームを保存する", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ id: "room-1" }, { status: 201 })),
    );
    const session = new GameSession("me");
    await session.createRoom();

    expect(latest().url).toBe("wss://example.test/api/rooms/room-1/ws");
    expect(session.connection).toEqual({ status: "connecting", attempt: 0 });
    expect(GameSession.savedRoomId()).toBe("room-1");

    latest().open();
    expect(session.connection).toEqual({ status: "open" });
  });

  it("届いたメッセージでゲームの状態が変わる", () => {
    const session = new GameSession("me");
    session.join("room-1");
    latest().open();
    latest().receive(roundStart);
    expect(session.game).toMatchObject({ phase: "playing", round: { roundNumber: 1 } });
  });

  it("返事を待っている間は次の操作を送らず、返事が届くと送れる", () => {
    const session = new GameSession("me");
    session.join("room-1");
    latest().open();

    expect(session.openMaterial()).toBe(true);
    expect(session.answer(13)).toBe(false);
    expect(session.pending).toBe("openMaterial");

    latest().receive({ type: "error", code: "no_more_materials" });
    expect(session.pending).toBeNull();
    expect(session.answer(13)).toBe(true);
    expect(latest().sent).toEqual([{ type: "openMaterial" }, { type: "answer", prefectureId: 13 }]);
  });

  it("つながる前は操作を送らない", () => {
    const session = new GameSession("me");
    session.join("room-1");
    expect(session.openMaterial()).toBe(false);
  });

  it("同じエラーが続いても、毎回別のエラーとして伝わる", () => {
    const session = new GameSession("me");
    session.join("room-1");
    latest().open();
    latest().receive({ type: "error", code: "invalid_action" });
    const first = session.lastError;
    latest().receive({ type: "error", code: "invalid_action" });
    expect(session.lastError?.code).toBe("invalid_action");
    expect(session.lastError).not.toBe(first);
  });

  it("予期せず切れると、待ってから同じルームにつなぎ直す", () => {
    const session = new GameSession("me");
    session.join("room-1");
    latest().open();
    session.openMaterial();
    latest().close(1006);

    expect(session.pending).toBeNull();
    expect(session.connection).toEqual({ status: "connecting", attempt: 0 });
    expect(FakeWebSocket.instances).toHaveLength(1);

    vi.advanceTimersByTime(8000);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(latest().url).toBe("wss://example.test/api/rooms/room-1/ws");
  });

  it("つながらないまま上限まで失敗すると、つなぎ直すのをやめる", () => {
    const session = new GameSession("me");
    session.join("room-1");
    for (let i = 0; i < MAX_RECONNECT_ATTEMPTS; i++) {
      latest().close(1006);
      vi.advanceTimersByTime(8000);
    }
    expect(session.connection).toEqual({ status: "closed", code: 1006 });
    expect(FakeWebSocket.instances).toHaveLength(MAX_RECONNECT_ATTEMPTS);
  });

  it("サーバーが理由をつけて閉じたときは、つなぎ直さない", () => {
    const session = new GameSession("me");
    session.join("room-1");
    latest().open();
    latest().close(1008);
    vi.advanceTimersByTime(8000);
    expect(session.connection).toEqual({ status: "closed", code: 1008 });
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("leaveの後は、つなぎ直さない", () => {
    const session = new GameSession("me");
    session.join("room-1");
    latest().open();
    session.leave();
    vi.advanceTimersByTime(8000);
    expect(session.connection).toEqual({ status: "idle" });
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it("ゲームが終わると保存したルームを消し、切れてもつなぎ直さない", () => {
    const session = new GameSession("me");
    session.join("room-1");
    latest().open();
    latest().receive({ type: "gameEnd", results: [] });
    expect(GameSession.savedRoomId()).toBeNull();

    latest().close(1006);
    vi.advanceTimersByTime(8000);
    expect(session.connection).toEqual({ status: "closed", code: 1006 });
  });

  it("onclickにそのまま渡しても動く", () => {
    const session = new GameSession("me");
    session.join("room-1");
    latest().open();
    const { openMaterial } = session;
    expect(openMaterial()).toBe(true);
  });
});
