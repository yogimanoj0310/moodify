import cors from "cors";
import express from "express";
import { createAgentRouter } from "./routes/agent.js";
import { createCardsRouter } from "./routes/cards.js";
import { createHistoryRouter } from "./routes/history.js";
import { requireAuth } from "./middleware/requireAuth.js";
import { createAuthRouter } from "./routes/auth.js";

export function createApp({ db, jwtSecret, jwtExpiresIn, clientOrigin, agentRunner = null }) {
  const app = express();

  app.use(cors({ origin: clientOrigin, credentials: true }));
  app.use(express.json({ limit: "16kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use(
    "/api/auth",
    createAuthRouter({ db, jwtSecret, jwtExpiresIn })
  );
  app.use("/api/agent", createAgentRouter({ db, jwtSecret, agentRunner }));
  app.use("/api/history", requireAuth(jwtSecret), createHistoryRouter({ db }));
  app.use("/api/card", createCardsRouter({ db }));
  app.get("/api/auth/me", requireAuth(jwtSecret), (req, res) => {
    const user = db
      .prepare("SELECT id, email, created_at FROM users WHERE id = ?")
      .get(req.user.id);
    if (!user) return res.status(401).json({ error: "Account no longer exists" });
    return res.json({
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.created_at
      }
    });
  });

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use((error, _req, res, _next) => {
    if (res.headersSent) {
      console.error("Request failed after response headers were sent:", error);
      return res.end();
    }
    if (error instanceof SyntaxError && "body" in error) {
      return res.status(400).json({ error: "Malformed JSON request body" });
    }
    if (error.status === 413) {
      return res.status(413).json({ error: "Request body is too large" });
    }
    console.error("Unhandled request error:", error);
    return res.status(500).json({ error: "Internal server error" });
  });

  return app;
}
