import type { ClientMessage, Material, ServerMessage } from "shared";

type MessageOf<T extends ServerMessage["type"]> = Extract<ServerMessage, { type: T }>;
export type RevealResult = MessageOf<"reveal">["results"][number];
export type GameEndResult = MessageOf<"gameEnd">["results"][number];

export type Round = {
  roundNumber: number;
  totalRounds: number;
  materialCount: number;
  materials: Material[];
};

// その時刻までの残り秒数。0より下にはならない
export const secondsUntil = (at: number, now: number) => Math.max(0, Math.ceil((at - now) / 1000));

// サーバーから届いたメッセージだけで作るゲームの状態
export type Game =
  | { phase: "playing"; round: Round; answer: number | null; totalScore: number }
  | {
      phase: "revealed";
      round: Round;
      answer: number | null;
      correctPrefectureId: number;
      results: RevealResult[];
      totalScore: number;
      // ブラウザの時計で数えた、次のラウンドへ自動で進む時刻
      advanceAt: number;
    }
  | { phase: "finished"; results: GameEndResult[] };

// ゲームとは別に変わる、接続の状態
export type Connection =
  | { status: "idle" }
  | { status: "connecting"; attempt: number }
  | { status: "open" }
  | { status: "closed"; code: number };

// 送ったが、まだ返事が届いていない操作
export type Pending = ClientMessage["type"] | null;

// 届いたメッセージから次の状態を作る。今の段階と合わないメッセージは無視する
export const applyServerMessage = (
  game: Game | null,
  message: ServerMessage,
  userId: string,
  now: number,
): Game | null => {
  switch (message.type) {
    case "sync": {
      // 公開中なら、続いて届くrevealで公開の状態になる
      if (!message.round) return game;
      const { roundNumber, materialCount, openedMaterials, answer } = message.round;
      return {
        phase: "playing",
        round: { roundNumber, totalRounds: message.totalRounds, materialCount, materials: openedMaterials },
        answer,
        totalScore: message.totalScore,
      };
    }
    case "roundStart": {
      const { roundNumber, totalRounds, materialCount } = message;
      return {
        phase: "playing",
        round: { roundNumber, totalRounds, materialCount, materials: [] },
        answer: null,
        totalScore: game && game.phase !== "finished" ? game.totalScore : 0,
      };
    }
    case "material": {
      if (game?.phase !== "playing") return game;
      // 同じ資料が2回届いても壊れないよう、届いた順ではなくindexの位置に入れる
      const materials = [...game.round.materials];
      materials[message.index] = message.material;
      return { ...game, round: { ...game.round, materials } };
    }
    case "reveal": {
      if (game?.phase !== "playing" && game?.phase !== "revealed") return game;
      const me = message.results.find((result) => result.userId === userId);
      return {
        phase: "revealed",
        round: game.round,
        answer: me?.answer ?? game.answer,
        correctPrefectureId: message.correctPrefectureId,
        results: message.results,
        totalScore: me?.totalScore ?? game.totalScore,
        advanceAt: now + message.advanceInMs,
      };
    }
    case "gameEnd":
      return { phase: "finished", results: message.results };
    case "error":
      return game;
  }
};

// 届いたメッセージが、返事を待っている操作への返事かどうか
export const isResponseTo = (pending: Pending, message: ServerMessage) => {
  if (!pending) return false;
  if (message.type === "error" || message.type === "sync") return true;
  switch (pending) {
    case "openMaterial":
      return message.type === "material";
    case "answer":
      return message.type === "reveal";
    case "nextRound":
      return message.type === "roundStart" || message.type === "gameEnd";
  }
};
