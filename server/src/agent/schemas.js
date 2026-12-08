import { z } from "zod";
import {
  movieDetailsOutputSchema,
  movieSummarySchema,
  moodCardContentSchema,
  publishMoodCardInputSchema,
  publishMoodCardOutputSchema,
  songSchema
} from "../tools/schemas.js";

export const planSchema = z
  .object({
    plan: z.array(z.string().trim().min(1).max(180)).min(2).max(5)
  })
  .strict();

const moviePickSchema = z
  .object({
    id: z.number().int().positive(),
    whyItFits: z.string().trim().min(1).max(500)
  })
  .strict();

const songPickSchema = z
  .object({
    id: z.number().int().positive(),
    whyItFits: z.string().trim().min(1).max(300)
  })
  .strict();

const completedDecisionSchema = z
  .object({
    status: z.literal("completed"),
    summary: z.string().trim().min(1).max(700),
    movies: z.array(moviePickSchema).min(3).max(5),
    songs: z.array(songPickSchema).min(5).max(8)
  })
  .strict()
  .superRefine((decision, context) => {
    for (const [collectionName, picks] of [
      ["movies", decision.movies],
      ["songs", decision.songs]
    ]) {
      const ids = picks.map((pick) => pick.id);
      if (new Set(ids).size !== ids.length) {
        context.addIssue({
          code: "custom",
          path: [collectionName],
          message: "Recommendation IDs must be unique"
        });
      }
    }
  });

export const agentDecisionSchema = z.discriminatedUnion("status", [
  completedDecisionSchema,
  z
    .object({
      status: z.literal("needs_clarification"),
      question: z.string().trim().min(1).max(500)
    })
    .strict()
]);

export const agentResultSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("completed"),
      summary: z.string().trim().min(1).max(700),
      movies: z
        .array(
          movieSummarySchema.extend({
            trailerUrl: z.string().url().nullable(),
            whyItFits: z.string().trim().min(1).max(500)
          })
        )
        .min(3)
        .max(5),
      songs: z
        .array(songSchema.extend({ whyItFits: z.string().trim().min(1).max(300) }))
        .min(5)
        .max(8),
      moodCard: publishMoodCardOutputSchema.optional()
    })
    .strict(),
  z
    .object({
      status: z.literal("needs_clarification"),
      question: z.string().trim().min(1).max(500),
      moodCard: publishMoodCardOutputSchema.optional()
    })
    .strict()
]);

export const pendingActionSchema = z
  .object({
    toolLogId: z.number().int().positive(),
    toolUseId: z.string().min(1),
    toolName: z.literal("publish_mood_card"),
    input: publishMoodCardInputSchema,
    content: moodCardContentSchema
  })
  .strict();

export const agentContinuationSchema = z
  .object({
    messages: z.array(z.unknown()).min(1).max(32),
    movieResults: z
      .array(z.union([movieSummarySchema, movieDetailsOutputSchema]))
      .max(160),
    songResults: z.array(songSchema).max(64),
    iterationsUsed: z.number().int().min(0).max(8),
    responseCount: z.number().int().min(1).max(9),
    publicationDecided: z.boolean(),
    publishedCard: publishMoodCardOutputSchema.optional()
  })
  .strict();
