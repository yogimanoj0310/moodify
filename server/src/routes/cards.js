import { Router } from "express";
import { z } from "zod";
import { moodCardContentSchema } from "../tools/schemas.js";

const publicCardSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().min(1),
    content: moodCardContentSchema,
    createdAt: z.string()
  })
  .strict();

export function createCardsRouter({ db }) {
  const router = Router();

  router.get("/:id", (req, res) => {
    const parsedId = z.string().uuid().safeParse(req.params.id);
    if (!parsedId.success) return res.status(400).json({ error: "Invalid mood card ID" });

    const card = db
      .prepare("SELECT id, title, content_json, created_at FROM mood_cards WHERE id = ?")
      .get(parsedId.data);
    if (!card) return res.status(404).json({ error: "Mood card not found" });

    try {
      return res.json(
        publicCardSchema.parse({
          id: card.id,
          title: card.title,
          content: JSON.parse(card.content_json),
          createdAt: card.created_at
        })
      );
    } catch (error) {
      console.error("Stored mood card is invalid:", error);
      return res.status(500).json({ error: "Mood card could not be loaded" });
    }
  });

  return router;
}
