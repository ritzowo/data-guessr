import type { Material } from "shared";

export type PlayerRound = {
  openedCount: number;
  answer: number | null;
  answeredAt: number | null;
};

export type Round = {
  roundNumber: number;
  prefectureId: number;
  materials: Material[];
  startedAt: number;
  players: Record<string, PlayerRound>;
};

export type GameState = {
  ownerId: string;
  phase: "waiting" | "playing" | "revealed" | "finished";
  currentRound: Round | null;
  scores: Record<string, number[]>;
};
