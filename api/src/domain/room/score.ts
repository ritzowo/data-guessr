import type { GameState, Round } from "./types";

export const ROUND_TIME_LIMIT_SEC = 300;

export type RoundResult = {
  isCorrect: boolean;
  openedCount: number;
  materialCount: number;
  elapsedSec: number;
};

export const calculateRoundScore = ({ isCorrect, openedCount, materialCount, elapsedSec }: RoundResult): number => {
  if (!isCorrect) return 0;
  const remainingSec = Math.max(ROUND_TIME_LIMIT_SEC - elapsedSec, 0);
  return (materialCount + 1 - openedCount) * 1000 + remainingSec * 12;
};

// ラウンドの各プレイヤーの得点を計算し、これまでの得点に加える
export const addRoundScores = (round: Round, scores: GameState["scores"]) => {
  const nextScores = { ...scores };
  const results: Record<string, { isCorrect: boolean; roundScore: number }> = {};

  for (const [userId, player] of Object.entries(round.players)) {
    const isCorrect = player.answer === round.prefectureId;
    const elapsedSec = Math.floor(((player.answeredAt ?? round.startedAt) - round.startedAt) / 1000);

    // プレイヤーのスコアを計算して、これまでの得点に加える
    const roundScore = calculateRoundScore({
      isCorrect,
      openedCount: player.openedCount,
      materialCount: round.materials.length,
      elapsedSec,
    });

    nextScores[userId] = [...(nextScores[userId] ?? []), roundScore];
    results[userId] = { isCorrect, roundScore };
  }
  return { scores: nextScores, results };
};
