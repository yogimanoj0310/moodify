import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import jwt from "jsonwebtoken";
import request from "supertest";
import { z } from "zod";
import { createAgentRunner } from "../src/agent/runner.js";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/db.js";
import { publishMoodCard } from "../src/tools/cards.js";
import {
  moodCardContentSchema,
  publishMoodCardInputSchema,
  publishMoodCardOutputSchema,
  searchMoviesInputSchema,
  searchMoviesOutputSchema,
  searchSongsInputSchema,
  searchSongsOutputSchema
} from "../src/tools/schemas.js";

const jwtSecret = "approval-test-secret-that-is-at-least-32-characters";
const clientOrigin = "http://localhost:5173";
const databases = [];

afterEach(() => {
  for (const db of databases.splice(0)) db.close();
});

const movies = [101, 102, 103, 104, 105].map((id) => ({
  id,
  title: `Movie ${id}`,
  overview: "A hopeful story",
  posterUrl: `https://example.com/poster-${id}.jpg`,
  rating: 8,
  releaseDate: "2025-01-01",
  originalLanguage: "te"
}));

const songs = [201, 202, 203, 204, 205].map((id) => ({
  id,
  title: `Song ${id}`,
  artist: "Example Artist",
  album: "Example Album",
  coverUrl: "https://example.com/cover.jpg",
  previewUrl: "https://example.com/preview.m4a",
  trackUrl: "https://example.com/track",
  durationMs: 180000
}));

function responseText(text) {
  return { content: [{ type: "text", text }] };
}

function toolResponse(name, id, input) {
  return { content: [{ type: "tool_use", id, name, input }] };
}

function createApprovalApp() {
  const db = createDatabase(":memory:");
  databases.push(db);
  const userId = Number(
    db.prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)").run(
      "publisher@example.com",
      "test-hash"
    ).lastInsertRowid
  );
  const token = jwt.sign({}, jwtSecret, { subject: String(userId), expiresIn: "1h" });
  const finalAnswer = responseText(
    JSON.stringify({
      status: "completed",
      summary: "A cozy selection for tonight.",
      movies: movies.slice(0, 3).map(({ id }) => ({ id, whyItFits: "It suits a relaxed evening." })),
      songs: songs.map(({ id }) => ({ id, whyItFits: "It keeps the mood warm." }))
    })
  );
  const responses = [
    responseText('{"plan":["Find movie recommendations","Find matching songs"]}'),
    toolResponse("search_movies", "search-movies", { query: "cozy Telugu" }),
    toolResponse("search_songs", "search-songs", { term: "cozy Telugu", limit: 5 }),
    toolResponse("publish_mood_card", "publish-card", {
      title: "A Cozy Telugu Evening",
      movieIds: movies.slice(0, 3).map(({ id }) => id),
      songIds: songs.map(({ id }) => id)
    }),
    finalAnswer
  ];
  const registry = {
    search_movies: {
      inputSchema: searchMoviesInputSchema,
      outputSchema: searchMoviesOutputSchema,
      run: async () => movies,
      summarize: (value) => `${value.length} movies found`,
      collect: (value, movieMap) => value.forEach((movie) => movieMap.set(movie.id, movie))
    },
    search_songs: {
      inputSchema: searchSongsInputSchema,
      outputSchema: searchSongsOutputSchema,
      run: async () => songs,
      summarize: (value) => `${value.length} songs found`,
      collect: (value, _movieMap, songMap) => value.forEach((song) => songMap.set(song.id, song))
    },
    publish_mood_card: {
      inputSchema: publishMoodCardInputSchema,
      outputSchema: publishMoodCardOutputSchema,
      requiresApproval: true,
      prepare: (input, movieMap, songMap) =>
        moodCardContentSchema.parse({
          movies: input.movieIds.map((id) => ({
            ...movieMap.get(id),
            trailerUrl: movieMap.get(id).trailerUrl ?? null
          })),
          songs: input.songIds.map((id) => songMap.get(id))
        }),
      run: (input, context) =>
        publishMoodCard(input, { ...context, clientOrigin, approved: true }),
      summarize: (card) => card.url,
      collect: () => {}
    }
  };
  const runner = createAgentRunner({
    client: { messages: { create: async () => responses.shift() } },
    clientOrigin,
    registry
  });
  return {
    db,
    userId,
    token,
    app: createApp({
      db,
      jwtSecret,
      jwtExpiresIn: "1h",
      clientOrigin,
      agentRunner: runner
    })
  };
}

async function requestApproval(setup) {
  const response = await request(setup.app)
    .post("/api/agent/run")
    .set("Authorization", `Bearer ${setup.token}`)
    .send({ prompt: "Find a cozy Telugu movie and songs, then publish a mood card" });
  assert.equal(response.status, 200);
  assert.match(response.text, /event: agent\.awaiting_approval/);
  const startedEvent = response.text.split("\n").find((line) => line.startsWith("data: "));
  return JSON.parse(startedEvent.slice("data: ".length)).runId;
}

test("publishing pauses for approval and creates a card only after approval", async () => {
  const setup = createApprovalApp();
  const runId = await requestApproval(setup);

  assert.equal(setup.db.prepare("SELECT COUNT(*) AS count FROM mood_cards").get().count, 0);
  assert.equal(
    setup.db.prepare("SELECT status FROM agent_runs WHERE id = ?").get(runId).status,
    "awaiting_approval"
  );
  assert.equal(
    setup.db
      .prepare("SELECT status FROM tool_logs WHERE run_id = ? AND tool_name = 'publish_mood_card'")
      .get(runId).status,
    "pending_approval"
  );

  const response = await request(setup.app)
    .post(`/api/agent/approve/${runId}`)
    .set("Authorization", `Bearer ${setup.token}`)
    .send({ approved: true });

  assert.equal(response.status, 200);
  assert.equal(response.body.publication, "approved");
  assert.equal(response.body.result.moodCard.title, "A Cozy Telugu Evening");
  assert.match(response.body.result.moodCard.url, /^http:\/\/localhost:5173\/card\//);
  assert.equal(setup.db.prepare("SELECT COUNT(*) AS count FROM mood_cards").get().count, 1);
  assert.equal(
    setup.db
      .prepare("SELECT status FROM tool_logs WHERE run_id = ? AND tool_name = 'publish_mood_card'")
      .get(runId).status,
    "succeeded"
  );
});

test("rejecting publication resumes recommendations without creating a card", async () => {
  const setup = createApprovalApp();
  const runId = await requestApproval(setup);
  const response = await request(setup.app)
    .post(`/api/agent/approve/${runId}`)
    .set("Authorization", `Bearer ${setup.token}`)
    .send({ approved: false });

  assert.equal(response.status, 200);
  assert.equal(response.body.publication, "rejected");
  assert.equal(response.body.result.status, "completed");
  assert.equal(response.body.result.moodCard, undefined);
  assert.equal(setup.db.prepare("SELECT COUNT(*) AS count FROM mood_cards").get().count, 0);
  assert.equal(
    setup.db
      .prepare("SELECT status FROM tool_logs WHERE run_id = ? AND tool_name = 'publish_mood_card'")
      .get(runId).status,
    "failed"
  );
});

test("guests cannot resolve an approval and malformed approval bodies are rejected", async () => {
  const setup = createApprovalApp();
  const runId = await requestApproval(setup);

  const malformed = await request(setup.app)
    .post(`/api/agent/approve/${runId}`)
    .set("Authorization", `Bearer ${setup.token}`)
    .send({ approved: "yes" });
  assert.equal(malformed.status, 400);

  const guest = await request(setup.app)
    .post(`/api/agent/approve/${runId}`)
    .send({ approved: true });
  assert.equal(guest.status, 401);
  assert.equal(setup.db.prepare("SELECT COUNT(*) AS count FROM mood_cards").get().count, 0);
});
