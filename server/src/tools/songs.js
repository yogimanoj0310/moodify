import { z } from "zod";
import { fetchJsonWithRetry } from "./api.js";
import { searchSongsInputSchema, searchSongsOutputSchema } from "./schemas.js";

const itunesSearchUrl = "https://itunes.apple.com/search";

export async function searchSongs(input, options = {}) {
  const args = searchSongsInputSchema.parse(input);
  const url = new URL(itunesSearchUrl);
  url.searchParams.set("term", args.term);
  url.searchParams.set("limit", String(args.limit));
  url.searchParams.set("media", "music");
  url.searchParams.set("entity", "song");
  url.searchParams.set("explicit", "Yes");

  const data = await fetchJsonWithRetry(url, options);
  const results = z
    .object({ results: z.array(z.unknown()) })
    .parse(data).results;
  const songs = results
    .map((track) => {
      const parsed = z
        .object({
          trackId: z.number().int().positive(),
          trackName: z.string().min(1),
          artistName: z.string().min(1),
          collectionName: z.string().optional(),
          artworkUrl100: z.string().url().nullable().optional(),
          previewUrl: z.string().url().nullable().optional(),
          trackViewUrl: z.string().url(),
          trackTimeMillis: z.number().int().positive().nullable().optional()
        })
        .parse(track);

      return {
        id: parsed.trackId,
        title: parsed.trackName,
        artist: parsed.artistName,
        album: parsed.collectionName ?? "Single",
        coverUrl: parsed.artworkUrl100 ?? null,
        previewUrl: parsed.previewUrl ?? null,
        trackUrl: parsed.trackViewUrl,
        durationMs: parsed.trackTimeMillis ?? null
      };
    })
    .slice(0, args.limit);

  return searchSongsOutputSchema.parse(songs);
}
