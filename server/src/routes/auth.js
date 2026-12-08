import bcrypt from "bcrypt";
import { Router } from "express";
import jwt from "jsonwebtoken";
import { loginBodySchema, registerBodySchema } from "../schemas/auth.js";

function validationError(res, error) {
  return res.status(400).json({
    error: "Invalid request body",
    details: error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message
    }))
  });
}

function publicUser(user) {
  return { id: user.id, email: user.email, createdAt: user.created_at };
}

function createToken(user, jwtSecret, expiresIn) {
  return jwt.sign({}, jwtSecret, {
    subject: String(user.id),
    expiresIn
  });
}

export function createAuthRouter({ db, jwtSecret, jwtExpiresIn }) {
  const router = Router();

  router.post("/register", async (req, res, next) => {
    const parsed = registerBodySchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed.error);

    try {
      const email = parsed.data.email.toLowerCase();
      const passwordHash = await bcrypt.hash(parsed.data.password, 12);
      const result = db
        .prepare("INSERT INTO users (email, password_hash) VALUES (?, ?)")
        .run(email, passwordHash);
      const user = db
        .prepare("SELECT id, email, created_at FROM users WHERE id = ?")
        .get(result.lastInsertRowid);

      return res.status(201).json({
        user: publicUser(user),
        token: createToken(user, jwtSecret, jwtExpiresIn)
      });
    } catch (error) {
      if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
        return res.status(409).json({ error: "An account with this email already exists" });
      }
      return next(error);
    }
  });

  router.post("/login", async (req, res, next) => {
    const parsed = loginBodySchema.safeParse(req.body);
    if (!parsed.success) return validationError(res, parsed.error);

    try {
      const user = db
        .prepare("SELECT id, email, password_hash, created_at FROM users WHERE email = ?")
        .get(parsed.data.email.toLowerCase());
      const passwordMatches = user
        ? await bcrypt.compare(parsed.data.password, user.password_hash)
        : false;

      if (!passwordMatches) {
        return res.status(401).json({ error: "Invalid email or password" });
      }

      return res.json({
        user: publicUser(user),
        token: createToken(user, jwtSecret, jwtExpiresIn)
      });
    } catch (error) {
      return next(error);
    }
  });

  return router;
}
