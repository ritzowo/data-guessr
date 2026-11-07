export type PlayerRound = {
  openedCount: number;
  answer: number | null;
};

export type Round = {
  roundNumber: number;
  prefectureId: number;
  materials: { content: string }[];
  players: Record<string, PlayerRound>;
};

export type GameState = {
  ownerId: string;
  phase: "waiting" | "playing" | "revealed" | "finished";
  currentRound: Round | null;
  scores: Record<string, number[]>;
};
