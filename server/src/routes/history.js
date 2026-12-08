import { Router } from "express";
import { z } from "zod";
import { agentResultSchema } from "../agent/schemas.js";

const querySchema = z
  .object({
    limit: z.coerce.number().int().min(1).max(50).default(20)
  })
  .strict();

const toolLogSchema = z
  .object({
    id: z.number().int().positive(),
    toolName: z.string().min(1),
    input: z.unknown(),
    output: z.unknown().nullable(),
    durationMs: z.number().int().nonnegative().nullable(),
    status: z.enum(["running", "pending_approval", "succeeded", "failed"]),
    createdAt: z.string()
  })
  .strict();

const historyRunSchema = z
  .object({
    id: z.string().uuid(),
    prompt: z.string(),
    status: z.enum(["running", "awaiting_approval", "completed", "failed"]),
    result: z.unknown().nullable(),
    createdAt: z.string(),
    toolLogs: z.array(toolLogSchema)
  })
  .strict();

function parseJson(value, schema) {
  if (value === null) return null;
  return schema.parse(JSON.parse(value));
}

export function createHistoryRouter({ db }) {
  const router = Router();

  router.get("/", (req, res) => {
    const parsedQuery = querySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      return res.status(400).json({
        error: "Invalid query parameters",
        details: parsedQuery.error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message
        }))
      });
    }

    try {
      const runs = db
        .prepare(
          `SELECT id, prompt, status, result_json, created_at
           FROM agent_runs
           WHERE user_id = ?
           ORDER BY created_at DESC
           LIMIT ?`
        )
        .all(req.user.id, parsedQuery.data.limit)
        .map((run) => {
          const toolLogs = db
            .prepare(
              `SELECT id, tool_name, input_json, output_json, duration_ms, status, created_at
               FROM tool_logs
               WHERE run_id = ?
               ORDER BY id`
            )
            .all(run.id)
            .map((log) =>
              toolLogSchema.parse({
                id: log.id,
                toolName: log.tool_name,
                input: JSON.parse(log.input_json),
                output: parseJson(log.output_json, z.unknown()),
                durationMs: log.duration_ms,
                status: log.status,
                createdAt: log.created_at
              })
            );
          const result = run.status === "completed" && run.result_json
            ? parseJson(run.result_json, agentResultSchema)
            : parseJson(run.result_json, z.unknown());
          return historyRunSchema.parse({
            id: run.id,
            prompt: run.prompt,
            status: run.status,
            result,
            createdAt: run.created_at,
            toolLogs
          });
        });

      return res.json({ runs });
    } catch (error) {
      console.error("Could not load agent history:", error);
      return res.status(500).json({ error: "Agent history could not be loaded" });
    }
  });

  return router;
}
