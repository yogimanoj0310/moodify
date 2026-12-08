import Anthropic from "@anthropic-ai/sdk";
import { createApp } from "./app.js";
import { createAgentRunner } from "./agent/runner.js";
import { loadConfig } from "./config.js";
import { createDatabase } from "./db.js";

const config = loadConfig();
const db = createDatabase(config.DATABASE_PATH);
const agentRunner = config.ANTHROPIC_API_KEY
  ? createAgentRunner({
      client: new Anthropic({ apiKey: config.ANTHROPIC_API_KEY }),
      model: config.ANTHROPIC_MODEL,
      clientOrigin: config.CLIENT_ORIGIN
    })
  : null;
const app = createApp({
  db,
  jwtSecret: config.JWT_SECRET,
  jwtExpiresIn: config.JWT_EXPIRES_IN,
  clientOrigin: config.CLIENT_ORIGIN,
  agentRunner
});

const server = app.listen(config.PORT, () => {
  console.log(`MoodReel API listening on port ${config.PORT}`);
});

function shutdown() {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
