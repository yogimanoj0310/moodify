import { z } from "zod";

const languageSchema = z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/);

export const searchMoviesInputSchema = z
  .object({
    query: z.string().trim().min(1).max(200),
    language: languageSchema.optional(),
    genre: z.string().trim().min(1).max(40).optional(),
    year: z.number().int().min(1874).max(new Date().getFullYear() + 5).optional()
  })
  .strict();

export const movieIdInputSchema = z
  .object({
    movieId: z.number().int().positive()
  })
  .strict();

export const searchSongsInputSchema = z
  .object({
    term: z.string().trim().min(1).max(200),
    limit: z.number().int().min(1).max(8)
  })
  .strict();

const uniqueIds = (ids, context) => {
  if (new Set(ids).size !== ids.length) {
    context.addIssue({
      code: "custom",
      message: "IDs must be unique"
    });
  }
};

export const publishMoodCardInputSchema = z
  .object({
    title: z.string().trim().min(3).max(100),
    movieIds: z.array(z.number().int().positive()).min(3).max(5),
    songIds: z.array(z.number().int().positive()).min(5).max(8)
  })
  .strict()
  .superRefine((input, context) => {
    uniqueIds(input.movieIds, context);
    uniqueIds(input.songIds, context);
  });

export const movieSummarySchema = z
  .object({
    id: z.number().int().positive(),
    title: z.string().min(1),
    overview: z.string(),
    posterUrl: z.string().url().nullable(),
    rating: z.number().min(0).max(10),
    releaseDate: z.string(),
    originalLanguage: z.string().min(2)
  })
  .strict();

export const searchMoviesOutputSchema = z.array(movieSummarySchema).max(20);

export const movieDetailsOutputSchema = movieSummarySchema
  .extend({
    runtimeMinutes: z.number().int().positive().nullable(),
    genres: z.array(z.string().min(1)),
    trailerUrl: z.string().url().nullable()
  })
  .strict();

export const songSchema = z
  .object({
    id: z.number().int().positive(),
    title: z.string().min(1),
    artist: z.string().min(1),
    album: z.string().min(1),
    coverUrl: z.string().url().nullable(),
    previewUrl: z.string().url().nullable(),
    trackUrl: z.string().url(),
    durationMs: z.number().int().positive().nullable()
  })
  .strict();

export const searchSongsOutputSchema = z.array(songSchema).max(8);

export const publishMoodCardOutputSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().min(1),
    url: z.string().url()
  })
  .strict();

export const moodCardContentSchema = z
  .object({
    movies: z
      .array(
        movieSummarySchema.extend({
          trailerUrl: z.string().url().nullable()
        })
      )
      .min(3)
      .max(5),
    songs: searchSongsOutputSchema.min(5)
  })
  .strict();
