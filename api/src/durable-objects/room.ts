import { DurableObject } from "cloudflare:workers";
import { USER_ID_HEADER } from "../libs/forward";

type Attachment = { userId: string };

export class Room extends DurableObject<Env> {
  async init(ownerId: string): Promise<void> {
    await this.ctx.storage.put("ownerId", ownerId);
  }

  async fetch(request: Request): Promise<Response> {
    const userId = request.headers.get(USER_ID_HEADER);
    if (!userId) return new Response("unauthorized", { status: 401 });

    const ownerId = await this.ctx.storage.get<string>("ownerId");
    if (!ownerId) return new Response("room not found", { status: 404 });
    if (ownerId !== userId) return new Response("forbidden", { status: 403 });

    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ userId } satisfies Attachment);

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    const attachment = ws.deserializeAttachment() as Attachment | null;
    if (!attachment) return ws.close(1008, "unauthorized");

    const { userId } = attachment;
    ws.send(JSON.stringify({ type: "echo", userId, message, connections: this.ctx.getWebSockets().length }));
  }

  webSocketClose(ws: WebSocket, code: number, reason: string): void {
    ws.close(code, reason);
  }
}
