import { randomUUID } from "node:crypto";
import {
  moodCardContentSchema,
  publishMoodCardInputSchema,
  publishMoodCardOutputSchema
} from "./schemas.js";

export function publishMoodCard(
  input,
  { db, userId, runId, content, clientOrigin, approved = false }
) {
  if (!approved) {
    throw new Error("Publishing a mood card requires explicit user approval");
  }
  if (!Number.isSafeInteger(userId) || userId < 1) {
    throw new Error("A signed-in user is required to publish a mood card");
  }

  const parsedInput = publishMoodCardInputSchema.parse(input);
  const parsedContent = moodCardContentSchema.parse(content);
  const movieIds = parsedContent.movies.map((movie) => movie.id);
  const songIds = parsedContent.songs.map((song) => song.id);
  if (
    JSON.stringify(parsedInput.movieIds) !== JSON.stringify(movieIds) ||
    JSON.stringify(parsedInput.songIds) !== JSON.stringify(songIds)
  ) {
    throw new Error("Card recommendations must come from this agent run");
  }

  const id = randomUUID();
  db.prepare(
    "INSERT INTO mood_cards (id, user_id, run_id, title, content_json) VALUES (?, ?, ?, ?, ?)"
  ).run(id, userId, runId, parsedInput.title, JSON.stringify(parsedContent));

  return publishMoodCardOutputSchema.parse({
    id,
    title: parsedInput.title,
    url: new URL(`/card/${id}`, clientOrigin).toString()
  });
}
