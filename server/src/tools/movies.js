import { z } from "zod";
import { fetchJsonWithRetry, ToolApiError } from "./api.js";
import {
  movieDetailsOutputSchema,
  movieIdInputSchema,
  movieSummarySchema,
  searchMoviesInputSchema,
  searchMoviesOutputSchema
} from "./schemas.js";

const tmdbBaseUrl = "https://api.themoviedb.org/3";
const tmdbImageBaseUrl = "https://image.tmdb.org/t/p/w500/";
const genreIds = new Map([
  ["action", 28],
  ["adventure", 12],
  ["animation", 16],
  ["comedy", 35],
  ["crime", 80],
  ["documentary", 99],
  ["drama", 18],
  ["family", 10751],
  ["fantasy", 14],
  ["history", 36],
  ["horror", 27],
  ["music", 10402],
  ["mystery", 9648],
  ["romance", 10749],
  ["science fiction", 878],
  ["sci-fi", 878],
  ["thriller", 53],
  ["war", 10752],
  ["western", 37]
]);

function posterUrl(path) {
  return typeof path === "string" && path.length > 0
    ? new URL(path.replace(/^\/+/, ""), tmdbImageBaseUrl).toString()
    : null;
}

function movieSummary(movie) {
  return movieSummarySchema.parse({
    id: movie.id,
    title: movie.title,
    overview: movie.overview ?? "",
    posterUrl: posterUrl(movie.poster_path),
    rating: movie.vote_average ?? 0,
    releaseDate: movie.release_date ?? "",
    originalLanguage: movie.original_language
  });
}

function tmdbUrl(path, apiKey, params = {}) {
  const url = new URL(`${tmdbBaseUrl}${path}`);
  url.searchParams.set("api_key", apiKey);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  return url;
}

function requireTmdbKey(apiKey) {
  if (!apiKey) {
    throw new ToolApiError("TMDB_API_KEY is not configured", {
      code: "TOOL_NOT_CONFIGURED"
    });
  }
}

export async function searchMovies(input, options = {}) {
  const args = searchMoviesInputSchema.parse(input);
  const apiKey = options.apiKey ?? process.env.TMDB_API_KEY;
  requireTmdbKey(apiKey);

  const normalizedGenre = args.genre?.toLowerCase();
  const genreId = normalizedGenre ? genreIds.get(normalizedGenre) : undefined;
  const query = args.genre && !genreId ? `${args.query} ${args.genre}` : args.query;
  const url = tmdbUrl("/search/movie", apiKey, {
    query,
    language: args.language ?? "en-US",
    year: args.year,
    include_adult: false
  });
  const data = await fetchJsonWithRetry(url, options);
  const results = z
    .object({ results: z.array(z.unknown()) })
    .parse(data).results;
  const movies = results
    .filter((movie) => {
      if (!genreId) return true;
      const parsed = z.object({ genre_ids: z.array(z.number().int()).optional() }).parse(movie);
      return parsed.genre_ids?.includes(genreId) ?? false;
    })
    .slice(0, 20)
    .map(movieSummary);

  return searchMoviesOutputSchema.parse(movies);
}

export async function getMovieDetails(input, options = {}) {
  const { movieId } = movieIdInputSchema.parse(input);
  const apiKey = options.apiKey ?? process.env.TMDB_API_KEY;
  requireTmdbKey(apiKey);

  const url = tmdbUrl(`/movie/${movieId}`, apiKey, {
    language: options.language ?? "en-US",
    append_to_response: "videos"
  });
  const data = await fetchJsonWithRetry(url, options);
  const summary = movieSummary(data);
  const videos = z
    .object({
      results: z
        .array(
          z.object({
            key: z.string().min(1),
            site: z.string(),
            type: z.string(),
            official: z.boolean().optional()
          })
        )
        .default([])
    })
    .parse(data.videos ?? {}).results;
  const trailer = videos.find(
    (video) => video.site === "YouTube" && video.type === "Trailer" && video.official
  ) ?? videos.find((video) => video.site === "YouTube" && video.type === "Trailer");

  return movieDetailsOutputSchema.parse({
    ...summary,
    runtimeMinutes: data.runtime ?? null,
    genres: z.array(z.object({ name: z.string().min(1) })).parse(data.genres ?? []).map((genre) => genre.name),
    trailerUrl: trailer ? `https://www.youtube.com/watch?v=${encodeURIComponent(trailer.key)}` : null
  });
}
