import { DurableObject } from "cloudflare:workers";
import { clientMessageCodec, serverMessageCodec, type ServerMessage } from "shared";
import { createDB } from "../db";
import { DatasetsRepository } from "../db/repositories/datasets-repository";
import { RoomsRepository } from "../db/repositories/rooms-repository";
import {
  selectPrefectureId,
  pickMaterials,
  startRound,
  openNextMaterial,
  judgeAnswer,
  isAllAnswered,
  finishRound,
  isFinalRound,
  finishGame,
  TOTAL_ROUNDS,
  AUTO_ADVANCE_MS,
  type GameState,
} from "../domain/room";
import { USER_ID_HEADER } from "../libs/forward";

const STATE_KEY = "state";
const sendMessage = (ws: WebSocket, message: ServerMessage) => ws.send(serverMessageCodec.encode(message));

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

    // 初期化済みのルームで、ルームを作った持ち主だけを通す
    const state = this.ctx.storage.kv.get<GameState>(STATE_KEY);
    if (!state) return new Response("Room not found", { status: 404 });
    if (state.ownerId !== userId) return new Response("Forbidden", { status: 403 });

    const webSocketPair = new WebSocketPair();
    const [client, server] = Object.values(webSocketPair);

    this.ctx.acceptWebSocket(server);

    server.serializeAttachment({ userId });
    this.sessions.set(server, { userId });

    // 接続が完了してかつ、ラウンドが始められる状況なら、次のラウンドを始める
    if (state.phase === "waiting") {
      await this.#startNextRound();
    } else {
      // 途中から接続し直したユーザーには今の状態を送り、公開中なら結果も送り直す
      sendMessage(server, this.#toSyncMessage(state, userId));
      if (state.phase === "revealed") {
        // 次のラウンドへ進むアラームの時刻から、残りの時間を出す
        const alarm = await this.ctx.storage.getAlarm();
        sendMessage(server, this.#toRevealMessage(state, Math.max(0, (alarm ?? Date.now()) - Date.now())));
      }
    }
    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  }

  async webSocketMessage(ws: WebSocket, message: ArrayBuffer | string) {
    // WebSocketのメッセージにはヘッダーがないので、接続時に保存したuserIdで判定する
    const session = this.sessions.get(ws);
    if (!session) return ws.close(1008, "Unknown connection");

    // JSONの読み取りと形の検証を一度に行う
    const parsed = typeof message === "string" ? clientMessageCodec.safeDecode(message) : undefined;
    if (!parsed?.success) return sendMessage(ws, { type: "error", code: "invalid_message" });

    const state = this.ctx.storage.kv.get<GameState>(STATE_KEY);
    if (!state) return ws.close(1011, "Room not found");

    switch (parsed.data.type) {
      case "openMaterial": {
        const result = openNextMaterial(state, session.userId);
        if (!result.ok) return sendMessage(ws, { type: "error", code: result.reason });

        const nextState = result.value.state;
        this.ctx.storage.kv.put(STATE_KEY, nextState);

        const index = nextState.currentRound!.players[session.userId].openedCount - 1;
        return sendMessage(ws, { type: "material", index, material: result.value.material });
      }
      case "answer": {
        const result = judgeAnswer(state, session.userId, parsed.data.prefectureId, Date.now());
        if (!result.ok) return sendMessage(ws, { type: "error", code: result.reason });

        // 全員が回答するまでは記録するだけ。正誤は全員がそろってから公開で一斉に伝える
        const nextState = result.value.state;
        if (!isAllAnswered(nextState)) {
          this.ctx.storage.kv.put(STATE_KEY, nextState);
          return;
        }
        return this.#revealRound(nextState);
      }
      case "nextRound": {
        if (state.phase !== "revealed") return sendMessage(ws, { type: "error", code: "invalid_action" });
        return this.#advance(state);
      }
    }
  }

  // 回答の公開から一定時間後に次へ進むためのアラーム
  async alarm() {
    // すでにゲームの状態が進んでいれば、公開中ではないので何もしない
    const state = this.ctx.storage.kv.get<GameState>(STATE_KEY);
    if (!state || state.phase !== "revealed") return;
    return this.#advance(state);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string, wasClean: boolean) {
    ws.close(code, reason);
    this.sessions.delete(ws);
  }

  // 最終ラウンドの後なら終了し、それ以外なら次のラウンドを始める
  async #advance(state: GameState) {
    if (isFinalRound(state)) return this.#finishGame(state);
    return this.#startNextRound();
  }

  async #startNextRound() {
    const prefectureId = selectPrefectureId();
    const datasetsRepository = new DatasetsRepository(createDB(this.env.DB));
    const materials = pickMaterials(await datasetsRepository.findMaterialsByPrefectureId(prefectureId));

    // D1を待つ間に他の処理が割り込むことがあるので、資料を取った後に状態を読む
    const state = this.ctx.storage.kv.get<GameState>(STATE_KEY);
    if (!state) return;

    const result = startRound(state, { prefectureId, materials }, Date.now());
    if (!result.ok) return;

    const nextState = result.value.state;
    const round = nextState.currentRound!;

    // ハイバネーションや再接続で失われないよう、送る前に保存する
    this.ctx.storage.kv.put(STATE_KEY, nextState);

    for (const ws of this.sessions.keys()) {
      // ラウンド開始の通知と、1枚目の資料を送る
      sendMessage(ws, {
        type: "roundStart",
        roundNumber: round.roundNumber,
        totalRounds: TOTAL_ROUNDS,
        materialCount: round.materials.length,
      });
      sendMessage(ws, {
        type: "material",
        index: 0,
        material: round.materials[0],
      });
    }
  }

  // 得点を確定して全員に結果を公開し、一定時間後に次のラウンドへ進む予約をする
  async #revealRound(state: GameState) {
    const result = finishRound(state);
    if (!result.ok) return;

    const nextState = result.value.state;

    this.ctx.storage.kv.put(STATE_KEY, nextState);
    await this.ctx.storage.setAlarm(Date.now() + AUTO_ADVANCE_MS);

    // 公開後は、全員に正解と得点を送る
    for (const ws of this.sessions.keys()) sendMessage(ws, this.#toRevealMessage(nextState, AUTO_ADVANCE_MS));
  }

  // 最終ラウンドの公開後にゲームを終え、全員に最終結果を送って、D1のルームを終了にする
  async #finishGame(state: GameState) {
    const result = finishGame(state);
    if (!result.ok) return;

    const roomsRepository = new RoomsRepository(createDB(this.env.DB));
    await roomsRepository.finish(this.ctx.id.name!);

    const nextState = result.value.state;
    this.ctx.storage.kv.put(STATE_KEY, nextState);

    const results = Object.entries(nextState.scores).map(([userId, roundScores]) => ({
      userId,
      roundScores,
      totalScore: roundScores.reduce((a, b) => a + b, 0),
    }));
    for (const ws of this.sessions.keys()) sendMessage(ws, { type: "gameEnd", results });
  }

  #toSyncMessage(state: GameState, userId: string): ServerMessage {
    const round = state.currentRound;
    const player = round?.players[userId];
    return {
      type: "sync",
      phase: state.phase,
      totalRounds: TOTAL_ROUNDS,
      round:
        round && player
          ? {
              roundNumber: round.roundNumber,
              materialCount: round.materials.length,
              openedMaterials: round.materials.slice(0, player.openedCount),
              answer: player.answer,
            }
          : null,
      totalScore: (state.scores[userId] ?? []).reduce((a, b) => a + b, 0),
    };
  }

  #toRevealMessage(state: GameState, advanceInMs: number): ServerMessage {
    const round = state.currentRound!;
    return {
      type: "reveal",
      roundNumber: round.roundNumber,
      correctPrefectureId: round.prefectureId,
      results: Object.entries(round.players).map(([userId, player]) => {
        const scores = state.scores[userId] ?? [];
        return {
          userId,
          answer: player.answer,
          openedCount: player.openedCount,
          roundScore: scores.at(-1) ?? 0,
          totalScore: scores.reduce((a, b) => a + b, 0),
        };
      }),
      advanceInMs,
    };
  }
}
