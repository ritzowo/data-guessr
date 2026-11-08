import type { Material } from "shared";
import { describe, expect, it } from "vitest";
import { applyServerMessage, isResponseTo, secondsUntil, type Game } from "./state";

const ME = "me";
const material = (name: string): Material => ({
  name,
  value: 1,
  note: "",
  referenceYear: "2024年",
  average: null,
  ratio: null,
  sourceUrl: null,
});
const NOW = 1_000_000;
const round = { roundNumber: 2, totalRounds: 5, materialCount: 7 };
const playing: Game = {
  phase: "playing",
  round: { ...round, materials: [material("a")] },
  answer: null,
  totalScore: 100,
};

describe("applyServerMessage", () => {
  it("roundStartで資料のない新しいラウンドになり、合計得点は引き継ぐ", () => {
    const next = applyServerMessage(
      playing,
      { type: "roundStart", roundNumber: 3, totalRounds: 5, materialCount: 5 },
      ME,
      NOW,
    );
    expect(next).toEqual({
      phase: "playing",
      round: { roundNumber: 3, totalRounds: 5, materialCount: 5, materials: [] },
      answer: null,
      totalScore: 100,
    });
  });

  it("materialはindexの位置に入り、同じものが2回届いても増えない", () => {
    const message = { type: "material", index: 1, material: material("b") } as const;
    const once = applyServerMessage(playing, message, ME, NOW);
    const twice = applyServerMessage(once, message, ME, NOW);
    expect(twice?.phase === "playing" && twice.round.materials.map((m) => m.name)).toEqual(["a", "b"]);
  });

  it("プレイ中でなければmaterialは無視する", () => {
    const finished: Game = { phase: "finished", results: [] };
    expect(applyServerMessage(finished, { type: "material", index: 0, material: material("x") }, ME, NOW)).toBe(
      finished,
    );
  });

  it("syncで開いた資料と回答を戻す", () => {
    const next = applyServerMessage(
      null,
      {
        type: "sync",
        phase: "playing",
        totalRounds: 5,
        round: { roundNumber: 2, materialCount: 7, openedMaterials: [material("a"), material("b")], answer: 13 },
        totalScore: 50,
      },
      ME,
      NOW,
    );
    expect(next).toEqual({
      phase: "playing",
      round: { ...round, materials: [material("a"), material("b")] },
      answer: 13,
      totalScore: 50,
    });
  });

  it("revealで自分の結果から回答と合計得点を取り、残り時間から次へ進む時刻を出す", () => {
    const next = applyServerMessage(
      playing,
      {
        type: "reveal",
        roundNumber: 2,
        correctPrefectureId: 13,
        results: [
          { userId: "other", answer: 1, openedCount: 7, roundScore: 0, totalScore: 0 },
          { userId: ME, answer: 13, openedCount: 1, roundScore: 9600, totalScore: 9700 },
        ],
        advanceInMs: 7_000,
      },
      ME,
      NOW,
    );
    expect(next).toMatchObject({
      phase: "revealed",
      answer: 13,
      correctPrefectureId: 13,
      totalScore: 9700,
      advanceAt: NOW + 7_000,
    });
  });

  it("ゲームが始まっていなければrevealは無視する", () => {
    expect(
      applyServerMessage(
        null,
        { type: "reveal", roundNumber: 1, correctPrefectureId: 1, results: [], advanceInMs: 0 },
        ME,
        NOW,
      ),
    ).toBeNull();
  });

  it("gameEndで最終結果になる", () => {
    const results = [{ userId: ME, roundScores: [1, 2], totalScore: 3 }];
    expect(applyServerMessage(playing, { type: "gameEnd", results }, ME, NOW)).toEqual({ phase: "finished", results });
  });

  it("errorでは状態を変えない", () => {
    expect(applyServerMessage(playing, { type: "error", code: "no_more_materials" }, ME, NOW)).toBe(playing);
  });
});

describe("secondsUntil", () => {
  it("残りを秒に切り上げ、過ぎたら0にする", () => {
    expect(secondsUntil(10_000, 0)).toBe(10);
    expect(secondsUntil(10_000, 9_001)).toBe(1);
    expect(secondsUntil(10_000, 12_000)).toBe(0);
  });
});

describe("isResponseTo", () => {
  it("操作ごとに、対応する返事で待ちが終わる", () => {
    expect(isResponseTo("openMaterial", { type: "material", index: 1, material: material("a") })).toBe(true);
    expect(
      isResponseTo("answer", { type: "reveal", roundNumber: 1, correctPrefectureId: 1, results: [], advanceInMs: 0 }),
    ).toBe(true);
    expect(isResponseTo("nextRound", { type: "gameEnd", results: [] })).toBe(true);
    expect(isResponseTo("answer", { type: "material", index: 1, material: material("a") })).toBe(false);
  });

  it("errorとsyncは、どの操作の待ちも終わらせる", () => {
    expect(isResponseTo("openMaterial", { type: "error", code: "no_more_materials" })).toBe(true);
    expect(isResponseTo("answer", { type: "sync", phase: "playing", totalRounds: 5, round: null, totalScore: 0 })).toBe(
      true,
    );
  });

  it("何も待っていなければ終わらせるものはない", () => {
    expect(isResponseTo(null, { type: "error", code: "invalid_action" })).toBe(false);
  });
});
