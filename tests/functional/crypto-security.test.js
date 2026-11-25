import { describe, it } from "mocha";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";

import env from "../../src/config/env.config.js";

import {
  generateToken
} from "../../src/utils/jwt.js";

import {
  createHash,
  isValidPassword
} from "../../src/utils/hash.js";

describe("Modulo 8 - Seguridad criptografica", function () {

  const password = "Testing-password-2026!";

  const user = {
    _id: new mongoose.Types.ObjectId(),
    email: "crypto-testing@example.com",
    role: "USER",
    password: "sensitive-test-password"
  };

  it("Genera un hash bcrypt y no almacena texto plano", async function () {

    const hash = await createHash(password);

    assert.equal(typeof hash, "string");
    assert.notEqual(hash, password);
    assert.match(hash, /^\$2[aby]\$/);
    assert.equal(hash.length, 60);
  });

  it("Utiliza diez rondas de bcrypt", async function () {

    const hash = await createHash(password);

    assert.equal(
      bcrypt.getRounds(hash),
      10
    );
  });

  it("Genera hashes diferentes para una misma contrasena", async function () {

    const first = await createHash(password);
    const second = await createHash(password);

    assert.notEqual(first, second);

    assert.equal(
      await bcrypt.compare(password, first),
      true
    );

    assert.equal(
      await bcrypt.compare(password, second),
      true
    );
  });

  it("Verifica correctamente una contrasena valida", async function () {

    const hash = await createHash(password);

    assert.equal(
      await bcrypt.compare(password, hash),
      true
    );
  });

  it("Rechaza una contrasena incorrecta", async function () {

    const hash = await createHash(password);

    assert.equal(
      await bcrypt.compare("incorrect-password", hash),
      false
    );
  });

  it("Rechaza una contrasena vacia frente a un hash valido", async function () {

    const hash = await createHash(password);

    assert.equal(
      await bcrypt.compare("", hash),
      false
    );
  });

  it("Genera un JWT firmado con la configuracion actual", function () {

    const token = generateToken(user);

    const payload = jwt.verify(
      token,
      env.JWT_SECRET
    );

    assert.equal(
      payload.id,
      user._id.toString()
    );

    assert.equal(payload.email, user.email);
    assert.equal(payload.role, user.role);
  });

  it("No incorpora contrasenas ni secretos en el JWT", function () {

    const token = generateToken(user);
    const payload = jwt.decode(token);

    assert.deepEqual(
      Object.keys(payload).sort(),
      ["id", "email", "role", "iat", "exp"].sort()
    );

    assert.ok(
      !JSON.stringify(payload).includes(
        user.password
      )
    );

    assert.ok(
      !JSON.stringify(payload).includes(
        env.JWT_SECRET
      )
    );
  });

  it("Genera tokens con expiracion valida", function () {

    const payload = jwt.decode(
      generateToken(user)
    );

    assert.ok(Number.isInteger(payload.iat));
    assert.ok(Number.isInteger(payload.exp));
    assert.ok(payload.exp > payload.iat);

    assert.ok(
      payload.exp > Math.floor(Date.now() / 1000)
    );
  });

  it("Rechaza tokens firmados con otro secreto", function () {

    const token = generateToken(user);

    const otherSecret =
      randomBytes(32).toString("hex");

    assert.throws(
      () => jwt.verify(token, otherSecret),
      { name: "JsonWebTokenError" }
    );
  });

  it("Rechaza tokens con roles manipulados", function () {

    const token = generateToken(user);

    const [header, body, signature] =
      token.split(".");

    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString()
    );

    payload.role = "ADMIN";

    const modified = Buffer.from(
      JSON.stringify(payload)
    ).toString("base64url");

    const tampered =
      header + "." + modified + "." + signature;

    assert.throws(
      () => jwt.verify(tampered, env.JWT_SECRET),
      { name: "JsonWebTokenError" }
    );
  });

  it("Rechaza tokens expirados", function () {

    const token = jwt.sign(
      {
        id: user._id.toString(),
        email: user.email,
        role: user.role
      },
      env.JWT_SECRET,
      { expiresIn: -1 }
    );

    assert.throws(
      () => jwt.verify(token, env.JWT_SECRET),
      { name: "TokenExpiredError" }
    );
  });
});
