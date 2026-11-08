import { clientMessageCodec, serverMessageCodec, type ClientMessage, type ErrorCode } from "shared";
import { reconnectDelay, shouldReconnect } from "./reconnect";
import { applyServerMessage, isResponseTo, type Connection, type Game, type Pending } from "./state";

const ROOM_ID_KEY = "data-guessr:room-id";

// sessionStorageが使えない環境でも動くように、失敗は無視する
const savedRoom = {
  get: () => {
    try {
      return sessionStorage.getItem(ROOM_ID_KEY);
    } catch {
      return null;
    }
  },
  set: (roomId: string) => {
    try {
      sessionStorage.setItem(ROOM_ID_KEY, roomId);
    } catch {}
  },
  remove: () => {
    try {
      sessionStorage.removeItem(ROOM_ID_KEY);
    } catch {}
  },
};

// 1つのルームとのWebSocketの接続と、届いたメッセージから作るゲームの状態を持つ
export class GameSession {
  roomId = $state<string | null>(null);
  pending = $state<Pending>(null);
  // 中身を書き換えず、毎回入れ替えるだけなので、深く監視しないrawにする
  connection = $state.raw<Connection>({ status: "idle" });
  game = $state.raw<Game | null>(null);
  lastError = $state.raw<{ code: ErrorCode; id: number } | null>(null);

  readonly userId: string;
  #socket: WebSocket | null = null;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  #errorId = 0;

  constructor(userId: string) {
    this.userId = userId;
  }

  // ページを読み直す前に遊んでいたルーム
  static savedRoomId() {
    return savedRoom.get();
  }

  // 操作はonclickにそのまま渡せるよう、thisが外れないアロー関数にする

  // ソロのルームを作って接続する
  createRoom = async () => {
    const response = await fetch("/api/rooms", {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "solo" }),
    });
    if (!response.ok) throw new Error(`ルームを作成できませんでした (${response.status})`);
    const { id } = (await response.json()) as { id: string };
    this.join(id);
  };

  // ルームに接続する。途中のルームなら、サーバーから今の状態が届く
  join = (roomId: string) => {
    this.leave();
    this.roomId = roomId;
    this.game = null;
    savedRoom.set(roomId);
    this.#connect(0);
  };

  // 接続を閉じて、再接続もやめる
  leave = () => {
    clearTimeout(this.#retryTimer);
    const socket = this.#socket;
    this.#socket = null;
    socket?.close(1000);
    this.connection = { status: "idle" };
    this.pending = null;
  };

  openMaterial = () => this.#send({ type: "openMaterial" });

  answer = (prefectureId: number) => this.#send({ type: "answer", prefectureId });

  nextRound = () => this.#send({ type: "nextRound" });

  #connect(attempt: number) {
    const protocol = location.protocol === "https:" ? "wss:" : "ws:";
    const socket = new WebSocket(`${protocol}//${location.host}/api/rooms/${this.roomId}/ws`);
    let opened = false;
    this.#socket = socket;
    this.connection = { status: "connecting", attempt };

    socket.addEventListener("open", () => {
      opened = true;
      this.connection = { status: "open" };
    });
    socket.addEventListener("message", (event) => this.#receive(event.data));
    socket.addEventListener("close", (event) => {
      // leave()で閉じた古い接続なら何もしない
      if (this.#socket !== socket) return;
      this.#socket = null;
      this.pending = null;

      // 一度つながっていれば、失敗の回数を数え直す
      const nextAttempt = opened ? 0 : attempt + 1;
      if (this.game?.phase === "finished" || !shouldReconnect(event.code, nextAttempt)) {
        this.connection = { status: "closed", code: event.code };
        return;
      }
      this.connection = { status: "connecting", attempt: nextAttempt };
      this.#retryTimer = setTimeout(() => this.#connect(nextAttempt), reconnectDelay(nextAttempt));
    });
  }

  #receive(data: unknown) {
    const parsed = typeof data === "string" ? serverMessageCodec.safeDecode(data) : undefined;
    if (!parsed?.success) {
      console.warn("読めないメッセージを受け取りました", data);
      return;
    }

    const message = parsed.data;
    if (isResponseTo(this.pending, message)) this.pending = null;
    if (message.type === "error") this.lastError = { code: message.code, id: ++this.#errorId };
    // 終わったルームにはつなぎ直せないので、保存しておく必要がない
    if (message.type === "gameEnd") savedRoom.remove();
    this.game = applyServerMessage(this.game, message, this.userId, Date.now());
  }

  // 返事を待っている間は、次の操作を送らない
  #send(message: ClientMessage) {
    if (this.pending || this.#socket?.readyState !== WebSocket.OPEN) return false;
    this.#socket.send(clientMessageCodec.encode(message));
    this.pending = message.type;
    return true;
  }
}
