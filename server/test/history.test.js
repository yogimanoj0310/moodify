import assert from "node:assert/strict";
import { after, test } from "node:test";
import jwt from "jsonwebtoken";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/db.js";

const db = createDatabase(":memory:");
const jwtSecret = "history-test-secret-that-is-at-least-32-characters";
after(() => db.close());

const userId = Number(
  db.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(
    "history@example.com",
    "test-hash"
  ).lastInsertRowid
);
const runId = "f9d1c2b9-9cb1-4f82-9972-b3c0d29a1ee4";
const cardId = "135e11e4-d7fd-40d0-9092-3db5a022055d";
const movies = [1, 2, 3].map((id) => ({
  id,
  title: `Film ${id}`,
  overview: "A hopeful story",
  posterUrl: `https://example.com/poster-${id}.jpg`,
  rating: 7.5,
  releaseDate: "2025-01-01",
  originalLanguage: "te",
  trailerUrl: null,
  whyItFits: "It fits the mood."
}));
const songs = [11, 12, 13, 14, 15].map((id) => ({
  id,
  title: `Song ${id}`,
  artist: "Example Artist",
  album: "Example Album",
  coverUrl: "https://example.com/cover.jpg",
  previewUrl: "https://example.com/preview.m4a",
  trackUrl: "https://example.com/track",
  durationMs: 180000,
  whyItFits: "It matches the mood."
}));
const result = {
  status: "completed",
  summary: "A hopeful evening.",
  movies,
  songs
};
const cardContent = {
  movies: movies.map(({ whyItFits, ...movie }) => movie),
  songs: songs.map(({ whyItFits, ...song }) => song)
};

db.prepare(
  "INSERT INTO agent_runs (id, user_id, prompt, status, result_json) VALUES (?, ?, ?, 'completed', ?)"
).run(runId, userId, "A hopeful Telugu film", JSON.stringify(result));
db.prepare(
  "INSERT INTO tool_logs (run_id, tool_name, input_json, output_json, duration_ms, status) VALUES (?, ?, ?, ?, ?, 'succeeded')"
).run(runId, "search_movies", JSON.stringify({ query: "hopeful Telugu" }), JSON.stringify([]), 18);
db.prepare(
  "INSERT INTO mood_cards (id, user_id, run_id, title, content_json) VALUES (?, ?, ?, ?, ?)"
).run(cardId, userId, runId, "A Hopeful Evening", JSON.stringify(cardContent));

const app = createApp({
  db,
  jwtSecret,
  jwtExpiresIn: "1h",
  clientOrigin: "http://localhost:5173"
});
const token = jwt.sign({}, jwtSecret, { subject: String(userId), expiresIn: "1h" });

test("history is private and includes validated tool logs for the signed-in user", async () => {
  const anonymous = await request(app).get("/api/history");
  assert.equal(anonymous.status, 401);

  const response = await request(app)
    .get("/api/history")
    .set("Authorization", `Bearer ${token}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.runs[0].id, runId);
  assert.equal(response.body.runs[0].toolLogs[0].toolName, "search_movies");
  assert.equal(response.body.runs[0].result.movies.length, 3);
});

test("public Mood Cards can be fetched without authentication", async () => {
  const response = await request(app).get(`/api/card/${cardId}`);
  assert.equal(response.status, 200);
  assert.equal(response.body.title, "A Hopeful Evening");
  assert.equal(response.body.content.songs.length, 5);

  const invalidId = await request(app).get("/api/card/not-a-uuid");
  assert.equal(invalidId.status, 400);
});
