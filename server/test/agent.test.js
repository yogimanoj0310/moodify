import assert from "node:assert/strict";
import { after, test } from "node:test";
import request from "supertest";
import { z } from "zod";
import { createAgentRunner } from "../src/agent/runner.js";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/db.js";
import { searchMoviesOutputSchema, searchSongsOutputSchema } from "../src/tools/schemas.js";

const db = createDatabase(":memory:");
after(() => db.close());

const movieResults = [1, 2, 3].map((id) => ({
  id,
  title: `Movie ${id}`,
  overview: "A hopeful story",
  posterUrl: `https://example.com/movie-${id}.jpg`,
  rating: 8,
  releaseDate: "2025-01-01",
  originalLanguage: "te"
}));

const songResults = [11, 12, 13, 14, 15].map((id) => ({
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
  return {
    content: [{ type: "tool_use", id, name, input }]
  };
}

function fakeRegistry() {
  return {
    search_movies: {
      inputSchema: z.object({ query: z.string() }),
      outputSchema: searchMoviesOutputSchema,
      run: async () => movieResults,
      summarize: (movies) => `${movies.length} movies found`,
      collect: (movies, movieMap) => {
        for (const movie of movies) movieMap.set(movie.id, movie);
      }
    },
    search_songs: {
      inputSchema: z.object({ term: z.string(), limit: z.number() }),
      outputSchema: searchSongsOutputSchema,
      run: async () => songResults,
      summarize: (songs) => `${songs.length} songs found`,
      collect: (songs, _movieMap, songMap) => {
        for (const song of songs) songMap.set(song.id, song);
      }
    }
  };
}

test("agent plans, selects tools, validates results, and logs each tool call", async () => {
  db.prepare("INSERT INTO agent_runs (id, prompt, status) VALUES (?, ?, 'running')").run(
    "agent-success",
    "A feel-good Telugu movie and songs"
  );
  const responses = [
    responseText('{"plan":["Find Telugu movies","Find matching songs"]}'),
    toolResponse("search_movies", "tool-1", { query: "feel-good Telugu" }),
    toolResponse("search_songs", "tool-2", { term: "feel-good Telugu", limit: 5 }),
    responseText(
      JSON.stringify({
        status: "completed",
        summary: "A bright Telugu watchlist.",
        movies: movieResults.map(({ id }) => ({ id, whyItFits: "It has a hopeful mood." })),
        songs: songResults.map(({ id }) => ({ id, whyItFits: "It matches the mood." }))
      })
    )
  ];
  const client = {
    messages: {
      create: async () => {
        const response = responses.shift();
        assert.ok(response, "unexpected model request");
        return response;
      }
    }
  };
  const events = [];
  const runner = createAgentRunner({ client, registry: fakeRegistry() });

  const result = await runner.run({
    runId: "agent-success",
    prompt: "A feel-good Telugu movie and songs",
    db,
    signal: new AbortController().signal,
    onEvent: (name, data) => events.push({ name, data })
  });

  assert.equal(result.status, "completed");
  assert.equal(result.movies.length, 3);
  assert.equal(result.songs.length, 5);
  assert.equal(result.movies[0].trailerUrl, null);
  assert.ok(events.some((event) => event.name === "plan"));
  assert.equal(events.filter((event) => event.name === "observation").length, 2);
  const logs = db.prepare("SELECT tool_name, status FROM tool_logs WHERE run_id = ? ORDER BY id").all(
    "agent-success"
  );
  assert.deepEqual(logs, [
    { tool_name: "search_movies", status: "succeeded" },
    { tool_name: "search_songs", status: "succeeded" }
  ]);
});

test("agent stops after eight tool iterations", async () => {
  db.prepare("INSERT INTO agent_runs (id, prompt, status) VALUES (?, ?, 'running')").run(
    "agent-loop-limit",
    "Keep looking"
  );
  let modelCalls = 0;
  const client = {
    messages: {
      create: async () => {
        modelCalls += 1;
        if (modelCalls === 1) return responseText('{"plan":["Search for suggestions","Review results"]}');
        return toolResponse("missing_tool", `tool-${modelCalls}`, {});
      }
    }
  };
  const runner = createAgentRunner({ client });

  await assert.rejects(
    () =>
      runner.run({
        runId: "agent-loop-limit",
        prompt: "Keep looking",
        db,
        signal: new AbortController().signal,
        onEvent: () => {}
      }),
    (error) => error.code === "AGENT_ITERATION_LIMIT"
  );
  assert.equal(modelCalls, 10);
  assert.equal(
    db.prepare("SELECT COUNT(*) AS count FROM tool_logs WHERE run_id = ?").get("agent-loop-limit")
      .count,
    8
  );
});

test("agent endpoint explains when the server API key is missing", async () => {
  const routeDb = createDatabase(":memory:");
  const app = createApp({
    db: routeDb,
    jwtSecret: "test-secret-that-is-at-least-32-characters-long",
    jwtExpiresIn: "1h",
    clientOrigin: "http://localhost:5173"
  });

  const response = await request(app)
    .post("/api/agent/run")
    .send({ prompt: "Recommend something for tonight" });
  assert.equal(response.status, 503);
  assert.match(response.body.error, /ANTHROPIC_API_KEY/);
  assert.equal(
    routeDb.prepare("SELECT COUNT(*) AS count FROM agent_runs").get().count,
    0
  );
  routeDb.close();
});

test("guest agent runs stream events and enforce the three-prompt limit", async () => {
  const routeDb = createDatabase(":memory:");
  const app = createApp({
    db: routeDb,
    jwtSecret: "test-secret-that-is-at-least-32-characters-long",
    jwtExpiresIn: "1h",
    clientOrigin: "http://localhost:5173",
    agentRunner: {
      run: async ({ onEvent }) => {
        onEvent("plan", { plan: ["Find options", "Ask a question if needed"] });
        return { status: "needs_clarification", question: "Which movie language do you prefer?" };
      }
    }
  });

  let guestCookie;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await request(app)
      .post("/api/agent/run")
      .set("Cookie", guestCookie ?? "")
      .send({ prompt: "Recommend something for tonight" });
    assert.equal(response.status, 200);
    assert.match(response.text, /event: plan/);
    assert.match(response.text, /event: agent\.clarification/);
    if (!guestCookie) guestCookie = response.headers["set-cookie"][0].split(";")[0];
  }

  const limited = await request(app)
    .post("/api/agent/run")
    .set("Cookie", guestCookie)
    .send({ prompt: "One more recommendation" });
  assert.equal(limited.status, 429);
  routeDb.close();
});
