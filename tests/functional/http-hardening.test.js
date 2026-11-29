import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";

import app from "../../src/app.js";
import env from "../../src/config/env.config.js";
import {
  generateToken,
  verifyToken
} from "../../src/utils/jwt.js";

describe("Endurecimiento HTTP y JWT", function () {
  const user = {
    _id: new mongoose.Types.ObjectId(),
    email: "security@example.com",
    role: "USER"
  };

  it("Genera exclusivamente JWT HS256", function () {
    const token = generateToken(user);

    assert.equal(
      jwt.decode(token, { complete: true }).header.alg,
      "HS256"
    );
  });

  it("Conserva la identidad del JWT", function () {
    const payload = verifyToken(generateToken(user));

    assert.equal(payload.id, String(user._id));
    assert.equal(payload.email, user.email);
    assert.equal(payload.role, user.role);
  });

  it("Sincroniza expiracion de token y cookie", function () {
    const payload = verifyToken(generateToken(user));

    assert.equal(
      (payload.exp - payload.iat) * 1000,
      env.JWT_COOKIE_MAX_AGE
    );
  });

  for (const algorithm of ["HS384", "HS512"]) {
    it("Rechaza algoritmo alternativo " + algorithm, async function () {
      const token = jwt.sign(
        {
          id: String(user._id),
          email: user.email,
          role: user.role
        },
        env.JWT_SECRET,
        {
          algorithm,
          expiresIn: "1h"
        }
      );

      assert.throws(() => verifyToken(token));

      const response = await request(app)
        .get("/api/sessions/current")
        .set("Cookie", "currentUser=" + token);

      assert.equal(response.status, 401);
    });
  }

  it("Rechaza JWT sin firma", function () {
    const token = jwt.sign(
      { id: String(user._id) },
      "",
      { algorithm: "none" }
    );

    assert.throws(() => verifyToken(token));
  });

  it("Rechaza JWT firmado con otro secreto", function () {
    const token = jwt.sign(
      { id: String(user._id) },
      "incorrect-secret",
      { algorithm: "HS256" }
    );

    assert.throws(() => verifyToken(token));
  });

  it("Oculta X-Powered-By", async function () {
    const response = await request(app)
      .get("/api/health");

    assert.equal(response.headers["x-powered-by"], undefined);
  });

  it("Impide MIME sniffing", async function () {
    const response = await request(app)
      .get("/api/health");

    assert.equal(
      response.headers["x-content-type-options"],
      "nosniff"
    );
  });

  it("Impide inclusion en frames", async function () {
    const response = await request(app)
      .get("/api/health");

    assert.equal(response.headers["x-frame-options"], "DENY");
  });

  it("Protege la informacion del referente", async function () {
    const response = await request(app)
      .get("/api/health");

    assert.equal(
      response.headers["referrer-policy"],
      "no-referrer"
    );
  });

  it("Evita cache de respuestas API", async function () {
    const response = await request(app)
      .get("/api/health");

    assert.equal(response.headers["cache-control"], "no-store");
  });

  it("No habilita CORS para origen desconocido", async function () {
    const response = await request(app)
      .get("/api/health")
      .set("Origin", "https://untrusted.invalid");

    assert.equal(
      response.headers["access-control-allow-origin"],
      undefined
    );
  });

  it("Bloquea escritura desde origen desconocido", async function () {
    const response = await request(app)
      .post("/api/sessions/logout")
      .set("Origin", "https://untrusted.invalid");

    assert.equal(response.status, 403);
    assert.equal(response.body.code, "FORBIDDEN");
  });

  it("Bloquea origen opaco null", async function () {
    const response = await request(app)
      .post("/api/sessions/logout")
      .set("Origin", "null");

    assert.equal(response.status, 403);
  });

  it("Permite solicitudes sin Origin", async function () {
    const response = await request(app)
      .post("/api/sessions/logout");

    assert.equal(response.status, 200);
  });

  it("Permite escritura del mismo origen", async function () {
    const response = await request(app)
      .post("/api/sessions/logout")
      .set("Host", "localhost:4000")
      .set("Origin", "http://localhost:4000");

    assert.equal(response.status, 200);
  });

  it("Logout conserva atributos de seguridad", async function () {
    const response = await request(app)
      .post("/api/sessions/logout");

    const cookie = response.headers["set-cookie"][0];

    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
    assert.match(cookie, /Path=\//i);
  });

  it("Rechaza JSON superior al limite", async function () {
    const response = await request(app)
      .post("/api/sessions/login")
      .send({
        email: "security@example.com",
        password: "x".repeat(110 * 1024)
      });

    assert.equal(response.status, 413);
    assert.equal(response.body.code, "PAYLOAD_TOO_LARGE");
  });

  it("Conserva errores JSON estandarizados", async function () {
    const response = await request(app)
      .post("/api/sessions/login")
      .set("Content-Type", "application/json")
      .send('{"email":');

    assert.equal(response.status, 400);
    assert.equal(response.body.code, "INVALID_JSON");
    assert.equal(response.headers["cache-control"], "no-store");
  });
});
