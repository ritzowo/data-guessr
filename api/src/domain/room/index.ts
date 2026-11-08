import { randomInt } from "node:crypto";
import type { ErrorCode, Material } from "shared";
import { addRoundScores } from "./score";
import type { GameState, Round } from "./types";

export type * from "./types";
export * from "./score";

export const TOTAL_ROUNDS = 5;
export const MATERIALS_PER_ROUND = 7;

export const AUTO_ADVANCE_MS = 10000;

export const selectPrefectureId = () => randomInt(1, 48);

// TODO: 平均に近いデータから順に出し、上位・ワーストのデータを後半に、1つの県だけのデータを最後に回す
export const pickMaterials = (materials: Material[]) => {
  const shuffled = [...materials];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, MATERIALS_PER_ROUND);
};

type ActionResult<T> = { ok: true; value: T } | { ok: false; reason: ErrorCode };

export const openNextMaterial = (
  state: GameState,
  userId: string,
): ActionResult<{ state: GameState; material: Round["materials"][number] }> => {
  const currRound = state.currentRound;
  const player = currRound?.players[userId];

  if (!currRound || !player || state.phase !== "playing") return { ok: false, reason: "invalid_action" };
  if (player.answer !== null) return { ok: false, reason: "already_answered" };
  if (player.openedCount >= currRound.materials.length) return { ok: false, reason: "no_more_materials" };

  // 開放した資料のインデックスをインクリメントする
  const index = player.openedCount;
  const next: GameState = {
    ...state,
    currentRound: { ...currRound, players: { ...currRound.players, [userId]: { ...player, openedCount: index + 1 } } },
  };
  return { ok: true, value: { state: next, material: currRound.materials[index] } };
};

export const judgeAnswer = (
  state: GameState,
  userId: string,
  prefectureId: number,
  now: number,
): ActionResult<{ state: GameState; isCorrect: boolean }> => {
  const currRound = state.currentRound;
  const player = currRound?.players[userId];

  if (!currRound || !player || state.phase !== "playing") return { ok: false, reason: "invalid_action" };
  if (player.answer !== null) return { ok: false, reason: "already_answered" };

  // 回答を記録する
  const next: GameState = {
    ...state,
    currentRound: {
      ...currRound,
      players: { ...currRound.players, [userId]: { ...player, answer: prefectureId, answeredAt: now } },
    },
  };
  return { ok: true, value: { state: next, isCorrect: prefectureId === currRound.prefectureId } };
};

export const isFinalRound = (state: GameState) => state.currentRound?.roundNumber === TOTAL_ROUNDS;

export const startRound = (
  state: GameState,
  question: Pick<Round, "prefectureId" | "materials">,
  now: number,
): ActionResult<{ state: GameState }> => {
  if (state.phase !== "waiting" && state.phase !== "revealed") return { ok: false, reason: "invalid_action" };
  if (isFinalRound(state)) return { ok: false, reason: "invalid_action" };
  if (question.materials.length === 0) return { ok: false, reason: "invalid_action" };

  // ラウンドの情報を更新して、playing に切り替える
  const newRound: Round = {
    ...question,
    roundNumber: (state.currentRound?.roundNumber ?? 0) + 1,
    startedAt: now,
    players: Object.fromEntries(
      Object.keys(state.scores).map((userId) => [userId, { openedCount: 1, answer: null, answeredAt: null }]),
    ),
  };
  return { ok: true, value: { state: { ...state, phase: "playing", currentRound: newRound } } };
};

export const isAllAnswered = (state: GameState) => {
  const currRound = state.currentRound;
  if (!currRound) return false;
  const players = Object.values(currRound.players);
  return players.length > 0 && players.every((p) => p.answer !== null);
};

// 全員が回答したラウンドを終え、得点を確定して公開の段階に進める
export const finishRound = (
  state: GameState,
): ActionResult<{ state: GameState; results: ReturnType<typeof addRoundScores>["results"] }> => {
  const currRound = state.currentRound;
  if (!currRound || state.phase !== "playing" || !isAllAnswered(state)) return { ok: false, reason: "invalid_action" };

  const { scores, results } = addRoundScores(currRound, state.scores);
  return { ok: true, value: { state: { ...state, phase: "revealed", scores }, results } };
};

export const finishGame = (state: GameState): ActionResult<{ state: GameState }> => {
  // 最終ラウンドの公開後に、ゲームを終える
  if (state.phase !== "revealed" || !isFinalRound(state)) return { ok: false, reason: "invalid_action" };
  return { ok: true, value: { state: { ...state, phase: "finished" } } };
};
