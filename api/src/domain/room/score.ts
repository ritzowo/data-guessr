import type { GameState, Round } from "./types";

export type RoundResult = {
  isCorrect: boolean;
  openedCount: number;
};

export const calculateRoundScore = ({ isCorrect }: RoundResult): number => {
  // TODO: スコアの計算の実装を行う
  return isCorrect ? 1 : 0;
};

// ラウンドの各プレイヤーの得点を計算し、これまでの得点に加える
export const addRoundScores = (round: Round, scores: GameState["scores"]) => {
  const nextScores = { ...scores };
  const results: Record<string, { isCorrect: boolean; roundScore: number }> = {};

  for (const [userId, player] of Object.entries(round.players)) {
    const isCorrect = player.answer === round.prefectureId;
    const roundScore = calculateRoundScore({ isCorrect, openedCount: player.openedCount });
    nextScores[userId] = [...(nextScores[userId] ?? []), roundScore];
    results[userId] = { isCorrect, roundScore };
  }
  return { scores: nextScores, results };
};
