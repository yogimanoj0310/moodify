import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchJsonWithRetry, ToolApiError } from "../src/tools/api.js";
import { getMovieDetails, searchMovies } from "../src/tools/movies.js";
import { searchSongs } from "../src/tools/songs.js";

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers }
  });
}

test("searchMovies validates inputs, applies TMDB filters, and maps results", async () => {
  let requestedUrl;
  const fetchImpl = async (url) => {
    requestedUrl = new URL(url);
    return jsonResponse({
      results: [
        {
          id: 11,
          title: "Feel-good film",
          overview: "A hopeful story",
          poster_path: "/poster.jpg",
          vote_average: 8.2,
          release_date: "2024-06-01",
          original_language: "te",
          genre_ids: [35]
        },
        {
          id: 12,
          title: "Dark mystery",
          overview: "",
          poster_path: null,
          vote_average: 6.1,
          release_date: "2024-03-01",
          original_language: "en",
          genre_ids: [9648]
        }
      ]
    });
  };

  const movies = await searchMovies(
    { query: "family fun", language: "te-IN", genre: "comedy", year: 2024 },
    { apiKey: "test-key", fetchImpl, baseDelayMs: 0 }
  );
  assert.equal(requestedUrl.searchParams.get("api_key"), "test-key");
  assert.equal(requestedUrl.searchParams.get("language"), "te-IN");
  assert.equal(requestedUrl.searchParams.get("year"), "2024");
  assert.deepEqual(movies.map((movie) => movie.id), [11]);
  assert.equal(movies[0].posterUrl, "https://image.tmdb.org/t/p/w500/poster.jpg");
  await assert.rejects(() => searchMovies({ query: "" }, { apiKey: "test-key" }));
});

test("getMovieDetails returns a validated YouTube trailer when one is available", async () => {
  const fetchImpl = async () =>
    jsonResponse({
      id: 42,
      title: "A Telugu story",
      overview: "A story",
      poster_path: null,
      vote_average: 7.4,
      release_date: "2022-01-01",
      original_language: "te",
      runtime: 120,
      genres: [{ name: "Drama" }],
      videos: {
        results: [
          { key: "trailer-key", site: "YouTube", type: "Trailer", official: true }
        ]
      }
    });

  const details = await getMovieDetails(
    { movieId: 42 },
    { apiKey: "test-key", fetchImpl, baseDelayMs: 0 }
  );
  assert.equal(details.runtimeMinutes, 120);
  assert.equal(details.trailerUrl, "https://www.youtube.com/watch?v=trailer-key");
  assert.deepEqual(details.genres, ["Drama"]);
});

test("searchSongs requests and maps iTunes preview metadata", async () => {
  let requestedUrl;
  const fetchImpl = async (url) => {
    requestedUrl = new URL(url);
    return jsonResponse({
      results: [
        {
          trackId: 99,
          trackName: "Bright Day",
          artistName: "Example Artist",
          collectionName: "Sunny Album",
          artworkUrl100: "https://example.com/cover.jpg",
          previewUrl: "https://example.com/preview.m4a",
          trackViewUrl: "https://example.com/track",
          trackTimeMillis: 180000
        }
      ]
    });
  };

  const songs = await searchSongs(
    { term: "happy Telugu", limit: 5 },
    { fetchImpl, baseDelayMs: 0 }
  );
  assert.equal(requestedUrl.searchParams.get("limit"), "5");
  assert.equal(requestedUrl.searchParams.get("media"), "music");
  assert.equal(songs[0].previewUrl, "https://example.com/preview.m4a");
  assert.equal(songs[0].artist, "Example Artist");
});

test("upstream rate limits are retried up to the configured retry count", async () => {
  let attempts = 0;
  const result = await fetchJsonWithRetry("https://example.com/data", {
    baseDelayMs: 0,
    fetchImpl: async () => {
      attempts += 1;
      return attempts < 3
        ? jsonResponse({ error: "limited" }, 429)
        : jsonResponse({ ok: true });
    }
  });

  assert.deepEqual(result, { ok: true });
  assert.equal(attempts, 3);
});

test("non-retryable upstream errors are surfaced without hiding their status", async () => {
  await assert.rejects(
    () =>
      fetchJsonWithRetry("https://example.com/data", {
        fetchImpl: async () => jsonResponse({}, 401)
      }),
    (error) => error instanceof ToolApiError && error.status === 401
  );
});
