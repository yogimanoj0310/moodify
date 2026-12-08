import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { Router } from "express";
import { z } from "zod";
import { agentContinuationSchema, pendingActionSchema } from "../agent/schemas.js";

const runBodySchema = z
  .object({
    prompt: z.string().trim().min(3).max(1000)
  })
  .strict();

const guestCookieName = "moodreel_guest";
const guestPromptLimit = 3;
const approvalBodySchema = z.object({ approved: z.boolean() }).strict();

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function validationError(res, error) {
  return res.status(400).json({
    error: "Invalid request body",
    details: error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message
    }))
  });
}

function bearerUser(req, db, jwtSecret) {
  const authorization = req.get("authorization");
  if (!authorization) return null;
  if (!authorization.startsWith("Bearer ")) {
    throw new Error("Invalid authorization header");
  }

  const payload = jwt.verify(authorization.slice(7), jwtSecret);
  if (
    typeof payload !== "object" ||
    typeof payload.sub !== "string" ||
    payload.kind === "guest" ||
    !/^[1-9]\d*$/.test(payload.sub) ||
    !Number.isSafeInteger(Number(payload.sub))
  ) {
    throw new Error("Invalid authentication token");
  }

  const user = db.prepare("SELECT id FROM users WHERE id = ?").get(Number(payload.sub));
  if (!user) throw new Error("Account no longer exists");
  return user;
}

function getGuestId(req, res, jwtSecret) {
  const cookie = (req.get("cookie") ?? "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${guestCookieName}=`));

  if (cookie) {
    const token = cookie.slice(guestCookieName.length + 1);
    try {
      const payload = jwt.verify(token, jwtSecret);
      if (typeof payload === "object" && payload.kind === "guest" && typeof payload.sub === "string") {
        return payload.sub;
      }
    } catch {
      // An invalid or expired guest cookie is replaced with a fresh guest session.
    }
  }

  const guestId = randomUUID();
  const token = jwt.sign({ kind: "guest" }, jwtSecret, {
    subject: guestId,
    expiresIn: "30d"
  });
  const sameSite = process.env.NODE_ENV === "production" ? "None; Secure" : "Lax";
  res.append(
    "Set-Cookie",
    `${guestCookieName}=${token}; HttpOnly; SameSite=${sameSite}; Path=/; Max-Age=2592000`
  );
  return guestId;
}

function sendEvent(res, eventName, payload) {
  if (res.destroyed || res.writableEnded) return;
  res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function approvalPreview(result) {
  return {
    title: result.actionPreview.title,
    movieTitles: result.actionPreview.movieTitles,
    songTitles: result.actionPreview.songTitles
  };
}

function savePendingApproval(db, runId, result) {
  const pendingAction = pendingActionSchema.parse(result.pendingAction);
  const continuation = agentContinuationSchema.parse(result.continuation);
  const preview = approvalPreview(result);
  db.prepare(
    `UPDATE agent_runs
     SET status = 'awaiting_approval', result_json = ?, pending_action_json = ?, agent_state_json = ?
     WHERE id = ?`
  ).run(
    JSON.stringify({ status: "awaiting_approval", action: preview }),
    JSON.stringify(pendingAction),
    JSON.stringify(continuation),
    runId
  );
  return preview;
}

export function createAgentRouter({ db, jwtSecret, agentRunner }) {
  const router = Router();

  router.post("/run", asyncRoute(async (req, res) => {
    const parsed = runBodySchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed.error);
    if (!agentRunner) {
      return res.status(503).json({
        error: "The recommendation agent is not configured. Set ANTHROPIC_API_KEY on the server."
      });
    }

    let user;
    try {
      user = bearerUser(req, db, jwtSecret);
    } catch {
      return res.status(401).json({ error: "Invalid or expired authentication token" });
    }

    const guestId = user ? null : getGuestId(req, res, jwtSecret);
    if (guestId) {
      const usage = db
        .prepare(
          `INSERT INTO guest_usage (guest_id, prompt_count)
           VALUES (?, 1)
           ON CONFLICT(guest_id) DO UPDATE
           SET prompt_count = prompt_count + 1
           WHERE prompt_count < ?`
        )
        .run(guestId, guestPromptLimit);
      if (usage.changes === 0) {
        return res.status(429).json({
          error: "Guest prompt limit reached. Sign in to continue."
        });
      }
    }

    const runId = randomUUID();
    db.prepare(
      "INSERT INTO agent_runs (id, user_id, guest_id, prompt, status) VALUES (?, ?, ?, ?, 'running')"
    ).run(runId, user?.id ?? null, guestId, parsed.data.prompt);

    res.status(200);
    res.set({
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.flushHeaders();
    sendEvent(res, "run.started", { runId });

    const controller = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const result = await agentRunner.run({
        runId,
        prompt: parsed.data.prompt,
        db,
        signal: controller.signal,
        userId: user?.id ?? null,
        onEvent: (eventName, data) => sendEvent(res, eventName, { runId, ...data })
      });
      if (result.status === "awaiting_approval") {
        const approval = savePendingApproval(db, runId, result);
        sendEvent(res, "agent.awaiting_approval", { runId, approval });
        return;
      }
      db.prepare(
        `UPDATE agent_runs
         SET status = 'completed', result_json = ?, pending_action_json = NULL, agent_state_json = NULL
         WHERE id = ?`
      ).run(JSON.stringify(result), runId);
      sendEvent(
        res,
        result.status === "needs_clarification" ? "agent.clarification" : "agent.completed",
        { runId, result }
      );
    } catch (error) {
      const failureCode = error.code ?? "AGENT_FAILED";
      db.prepare(
        `UPDATE agent_runs
         SET status = 'failed', result_json = ?, pending_action_json = NULL, agent_state_json = NULL
         WHERE id = ?`
      ).run(JSON.stringify({ error: failureCode }), runId);
      sendEvent(res, "run.failed", {
        runId,
        error: "The agent run failed. Please try again.",
        code: failureCode
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }));

  router.post(
    "/approve/:runId",
    asyncRoute(async (req, res) => {
      const parsedBody = approvalBodySchema.safeParse(req.body);
      if (!parsedBody.success) return validationError(res, parsedBody.error);
      const parsedRunId = z.string().uuid().safeParse(req.params.runId);
      if (!parsedRunId.success) {
        return res.status(400).json({ error: "Invalid run ID" });
      }
      if (!agentRunner) {
        return res.status(503).json({ error: "The recommendation agent is not configured" });
      }

      let user;
      try {
        user = bearerUser(req, db, jwtSecret);
      } catch {
        return res.status(401).json({ error: "Authentication required" });
      }
      if (!user) return res.status(401).json({ error: "Authentication required" });

      const run = db
        .prepare(
          "SELECT user_id, status, pending_action_json, agent_state_json FROM agent_runs WHERE id = ?"
        )
        .get(parsedRunId.data);
      if (!run) return res.status(404).json({ error: "Agent run not found" });
      if (run.user_id !== user.id) {
        return res.status(403).json({ error: "You cannot approve this agent run" });
      }
      if (run.status !== "awaiting_approval" || !run.pending_action_json || !run.agent_state_json) {
        return res.status(409).json({ error: "This run has no pending approval" });
      }

      let pendingAction;
      let continuation;
      try {
        pendingAction = pendingActionSchema.parse(JSON.parse(run.pending_action_json));
        continuation = agentContinuationSchema.parse(JSON.parse(run.agent_state_json));
      } catch (error) {
        console.error("Stored approval state is invalid:", error);
        return res.status(500).json({ error: "The pending approval could not be loaded" });
      }

      const claim = db
        .prepare(
          "UPDATE agent_runs SET status = 'running' WHERE id = ? AND user_id = ? AND status = 'awaiting_approval'"
        )
        .run(parsedRunId.data, user.id);
      if (claim.changes !== 1) {
        return res.status(409).json({ error: "This approval has already been resolved" });
      }

      try {
        const result = await agentRunner.resumeAfterApproval({
          runId: parsedRunId.data,
          db,
          signal: new AbortController().signal,
          onEvent: () => {},
          userId: user.id,
          pendingAction,
          continuation,
          approved: parsedBody.data.approved
        });
        if (result.status === "awaiting_approval") {
          const approval = savePendingApproval(db, parsedRunId.data, result);
          return res.status(202).json({
            runId: parsedRunId.data,
            status: "awaiting_approval",
            approval
          });
        }

        db.prepare(
          `UPDATE agent_runs
           SET status = 'completed', result_json = ?, pending_action_json = NULL, agent_state_json = NULL
           WHERE id = ?`
        ).run(JSON.stringify(result), parsedRunId.data);
        return res.json({
          runId: parsedRunId.data,
          status: "completed",
          publication: parsedBody.data.approved ? "approved" : "rejected",
          result
        });
      } catch (error) {
        const failureCode = error.code ?? "APPROVAL_RESUME_FAILED";
        console.error("Failed to resume agent after approval:", error);
        db.prepare(
          `UPDATE agent_runs
           SET status = 'failed', result_json = ?, pending_action_json = NULL, agent_state_json = NULL
           WHERE id = ?`
        ).run(JSON.stringify({ error: failureCode }), parsedRunId.data);
        return res.status(502).json({
          runId: parsedRunId.data,
          error: "The agent could not finish after resolving the approval.",
          code: failureCode
        });
      }
    })
  );

  return router;
}
