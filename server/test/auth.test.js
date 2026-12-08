import assert from "node:assert/strict";
import { after, test } from "node:test";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createDatabase } from "../src/db.js";

const db = createDatabase(":memory:");
const app = createApp({
  db,
  jwtSecret: "test-secret-that-is-at-least-32-characters-long",
  jwtExpiresIn: "1h",
  clientOrigin: "http://localhost:5173"
});

after(() => db.close());

test("health endpoint responds without authentication", async () => {
  const response = await request(app).get("/api/health");
  assert.equal(response.status, 200);
  assert.deepEqual(response.body, { status: "ok" });
});

test("registration validates input, hashes passwords, and returns a usable token", async () => {
  const response = await request(app)
    .post("/api/auth/register")
    .send({ email: "  demo@example.com ", password: "a secure password" });

  assert.equal(response.status, 201);
  assert.equal(response.body.user.email, "demo@example.com");
  assert.ok(response.body.token);
  const stored = db
    .prepare("SELECT password_hash FROM users WHERE email = ?")
    .get("demo@example.com");
  assert.notEqual(stored.password_hash, "a secure password");
});

test("registration rejects weak passwords and duplicate accounts", async () => {
  const weak = await request(app)
    .post("/api/auth/register")
    .send({ email: "weak@example.com", password: "short" });
  assert.equal(weak.status, 400);

  const unexpectedField = await request(app)
    .post("/api/auth/register")
    .send({ email: "unexpected@example.com", password: "a secure password", admin: true });
  assert.equal(unexpectedField.status, 400);

  const duplicate = await request(app)
    .post("/api/auth/register")
    .send({ email: "DEMO@example.com", password: "a secure password" });
  assert.equal(duplicate.status, 409);
});

test("login and protected identity reject invalid credentials and accept valid tokens", async () => {
  const invalid = await request(app)
    .post("/api/auth/login")
    .send({ email: "demo@example.com", password: "wrong password" });
  assert.equal(invalid.status, 401);

  const login = await request(app)
    .post("/api/auth/login")
    .send({ email: "DEMO@example.com", password: "a secure password" });
  assert.equal(login.status, 200);

  const identity = await request(app)
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${login.body.token}`);
  assert.equal(identity.status, 200);
  assert.equal(identity.body.user.email, "demo@example.com");
});
