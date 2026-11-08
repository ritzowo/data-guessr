import { z } from "zod";

// 都道府県コード（JIS X 0401: 1〜47）
export const prefectureIdSchema = z.number().int().min(1).max(47);

export const materialSchema = z.object({
  name: z.string(),
  value: z.number(),
  // 単位や対象の範囲などの説明
  note: z.string(),
  referenceYear: z.string(),
  // 47都道府県の単純平均と、値÷平均の倍率。1つの県にしかないデータはnull
  average: z.number().nullable(),
  ratio: z.number().nullable(),
  sourceUrl: z.string().nullable(),
});
export type Material = z.infer<typeof materialSchema>;

export const phaseSchema = z.enum(["waiting", "playing", "revealed", "finished"]);
export type Phase = z.infer<typeof phaseSchema>;

export const clientMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("openMaterial") }),
  z.object({ type: z.literal("answer"), prefectureId: prefectureIdSchema }),
  z.object({ type: z.literal("nextRound") }),
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;

export const errorCodeSchema = z.enum(["invalid_message", "invalid_action", "already_answered", "no_more_materials"]);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const serverMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("sync"),
    phase: phaseSchema,
    totalRounds: z.number().int(),
    round: z
      .object({
        roundNumber: z.number().int(),
        materialCount: z.number().int(),
        openedMaterials: z.array(materialSchema),
        answer: prefectureIdSchema.nullable(),
      })
      .nullable(),
    totalScore: z.number(),
  }),
  z.object({
    type: z.literal("roundStart"),
    roundNumber: z.number().int(),
    totalRounds: z.number().int(),
    materialCount: z.number().int(),
  }),
  z.object({
    type: z.literal("material"),
    index: z.number().int(),
    material: materialSchema,
  }),
  z.object({
    type: z.literal("reveal"),
    roundNumber: z.number().int(),
    correctPrefectureId: prefectureIdSchema,
    results: z.array(
      z.object({
        userId: z.string(),
        answer: prefectureIdSchema.nullable(),
        openedCount: z.number().int(),
        roundScore: z.number(),
        totalScore: z.number(),
      }),
    ),
    // 次のラウンドへ自動で進むまでの時間。時計のずれに左右されないよう、時刻ではなく残りの時間を送る
    advanceInMs: z.number().int(),
  }),
  z.object({
    type: z.literal("gameEnd"),
    results: z.array(
      z.object({
        userId: z.string(),
        roundScores: z.array(z.number()),
        totalScore: z.number(),
      }),
    ),
  }),
  z.object({
    type: z.literal("error"),
    code: errorCodeSchema,
  }),
]);
export type ServerMessage = z.infer<typeof serverMessageSchema>;

const jsonCodec = <T extends z.core.$ZodType>(schema: T) =>
  z.codec(z.string(), schema, {
    decode: (jsonString, ctx) => {
      try {
        return JSON.parse(jsonString);
      } catch (err) {
        ctx.issues.push({
          code: "invalid_format",
          format: "json",
          input: jsonString,
          message: err instanceof Error ? err.message : String(err),
        });
        return z.NEVER;
      }
    },
    encode: (value) => JSON.stringify(value),
  });

export const clientMessageCodec = jsonCodec(clientMessageSchema);
export const serverMessageCodec = jsonCodec(serverMessageSchema);
