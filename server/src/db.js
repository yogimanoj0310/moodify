import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";

export function createDatabase(databasePath) {
  if (databasePath !== ":memory:") {
    const resolvedPath = isAbsolute(databasePath)
      ? databasePath
      : resolve(process.cwd(), databasePath);
    mkdirSync(dirname(resolvedPath), { recursive: true });
    databasePath = resolvedPath;
  }

  const db = new Database(databasePath);
  db.pragma("foreign_keys = ON");
  if (databasePath !== ":memory:") {
    db.pragma("journal_mode = WAL");
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS agent_runs (
      id TEXT PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      guest_id TEXT,
      prompt TEXT NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('running', 'awaiting_approval', 'completed', 'failed')),
      result_json TEXT,
      pending_action_json TEXT,
      agent_state_json TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS tool_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      tool_name TEXT NOT NULL,
      input_json TEXT NOT NULL,
      output_json TEXT,
      duration_ms INTEGER,
      status TEXT NOT NULL CHECK (status IN ('running', 'pending_approval', 'succeeded', 'failed')),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS mood_cards (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      content_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS guest_usage (
      guest_id TEXT PRIMARY KEY,
      prompt_count INTEGER NOT NULL DEFAULT 0 CHECK (prompt_count >= 0),
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);

  const runColumns = db.prepare("PRAGMA table_info(agent_runs)").all();
  for (const [name, definition] of [
    ["guest_id", "TEXT"],
    ["pending_action_json", "TEXT"],
    ["agent_state_json", "TEXT"]
  ]) {
    if (!runColumns.some((column) => column.name === name)) {
      db.exec(`ALTER TABLE agent_runs ADD COLUMN ${name} ${definition}`);
    }
  }

  const toolLogsSchema = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'tool_logs'")
    .get();
  if (toolLogsSchema && !toolLogsSchema.sql.includes("'pending_approval'")) {
    db.pragma("foreign_keys = OFF");
    try {
      db.transaction(() => {
        db.exec(`
          CREATE TABLE tool_logs_migrated (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
            tool_name TEXT NOT NULL,
            input_json TEXT NOT NULL,
            output_json TEXT,
            duration_ms INTEGER,
            status TEXT NOT NULL CHECK (status IN ('running', 'pending_approval', 'succeeded', 'failed')),
            created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
          );
          INSERT INTO tool_logs_migrated
            (id, run_id, tool_name, input_json, output_json, duration_ms, status, created_at)
          SELECT id, run_id, tool_name, input_json, output_json, duration_ms, status, created_at
          FROM tool_logs;
          DROP TABLE tool_logs;
          ALTER TABLE tool_logs_migrated RENAME TO tool_logs;
        `);
      }).immediate();
    } finally {
      db.pragma("foreign_keys = ON");
    }
  }

  return db;
}
