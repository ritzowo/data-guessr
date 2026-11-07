import { DurableObject } from "cloudflare:workers";
import { type GameState } from "../domain/room";
import { USER_ID_HEADER } from "../libs/forward";

const STATE_KEY = "state";

export class Room extends DurableObject<Env> {
  sessions: Map<WebSocket, { userId: string }>;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sessions = new Map();

    this.ctx.getWebSockets().forEach((ws) => {
      const attachment = ws.deserializeAttachment();
      if (attachment) {
        this.sessions.set(ws, { ...attachment });
      }
    });
  }

  async init(createdBy: string) {
    if (this.ctx.storage.kv.get<GameState>(STATE_KEY)) return;

    const state: GameState = { ownerId: createdBy, phase: "waiting", currentRound: null, scores: { [createdBy]: [] } };
    this.ctx.storage.kv.put(STATE_KEY, state);
  }

  async fetch(request: Request): Promise<Response> {
    // Workerが認証したuserIdは、接続のリクエストのヘッダーでしか届かない
    const userId = request.headers.get(USER_ID_HEADER);
    if (!userId) return new Response("Unauthorized", { status: 401 });

    //  初期化済みのルームで、ルームを作った持ち主だけを通す
    const state = this.ctx.storage.kv.get<GameState>(STATE_KEY);
    if (!state) return new Response("Room not found", { status: 404 });
    if (state.ownerId !== userId) return new Response("Forbidden", { status: 403 });

    const webSocketPair = new WebSocketPair();
    const [client, server] = Object.values(webSocketPair);

    this.ctx.acceptWebSocket(server);

    server.serializeAttachment({ userId });
    this.sessions.set(server, { userId });

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(ws: WebSocket, message: ArrayBuffer | string) {
    ws.send(`[Durable Object] message: ${message}, connections: ${this.ctx.getWebSockets().length}`);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean) {
    ws.close(code, reason);
    this.sessions.delete(ws);
  }
}
