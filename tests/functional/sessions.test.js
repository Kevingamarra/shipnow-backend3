import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import bcrypt from "bcrypt";

import app from "../../src/app.js";
import User from "../../src/models/User.js";

describe("Modulo 8 - Autenticacion y sesiones", function () {
  this.timeout(15000);

  const prefix = `sessions-${randomUUID()}`;
  const password = "ShipNow-Test-123!";
  const email = `${prefix}@example.com`;

  const credentials = {
    email,
    password
  };

  const registration = (overrides = {}) => ({
    first_name: "Demo",
    last_name: "ShipNow",
    email: `${prefix}-${randomUUID()}@example.com`,
    password,
    ...overrides
  });

  const register = (overrides = {}) =>
    request(app)
      .post("/api/sessions/register")
      .send(registration(overrides));

  const login = (overrides = {}) =>
    request(app)
      .post("/api/sessions/login")
      .send({ ...credentials, ...overrides });

  const assertNoPassword = (body) => {
    assert.ok(!JSON.stringify(body).includes('"password":'));
    assert.ok(!JSON.stringify(body).includes(password));
    assert.ok(!JSON.stringify(body).includes("$2b$"));
  };

  const getCookie = (response) => {
    const cookies = response.headers["set-cookie"] || [];
    const cookie = cookies.find(
      value => value.startsWith("currentUser=")
    );

    assert.ok(cookie, "No se encontro la cookie currentUser");

    return cookie.split(";")[0];
  };

  before(async () => {
    await register({ email }).expect(201);
  });

  after(async () => {
    await User.deleteMany({
      email: { $regex: `^${prefix}` }
    });
  });

  it("Registra un usuario sin exponer su contrasena", async () => {
    const response = await register().expect(201);

    assert.equal(response.body.status, "success");
    assert.equal(response.body.payload.role, "USER");
    assert.ok(response.body.payload.id);
    assertNoPassword(response.body);
  });

  it("Normaliza el email durante el registro", async () => {
    const rawEmail = `${prefix}-NORMALIZED@EXAMPLE.COM`;

    const response = await register({
      email: `  ${rawEmail}  `
    }).expect(201);

    assert.equal(
      response.body.payload.email,
      rawEmail.toLowerCase()
    );
  });

  it("Impide registrar usuarios con privilegios ADMIN", async () => {
    const response = await register({
      role: "ADMIN"
    }).expect(201);

    assert.equal(response.body.payload.role, "USER");
  });

  it("Rechaza el registro de un email duplicado", async () => {
    await register({ email }).expect(409);
  });

  it("Rechaza contrasenas demasiado cortas", async () => {
    await register({
      password: "123"
    }).expect(400);
  });

  it("Rechaza emails invalidos", async () => {
    await register({
      email: "email-invalido"
    }).expect(400);
  });

  it("Almacena un hash bcrypt valido y no texto plano", async () => {
    const user = await User.findOne({ email })
      .select("+password")
      .lean();

    assert.ok(user);
    assert.notEqual(user.password, password);
    assert.equal(bcrypt.getRounds(user.password), 10);
    assert.equal(
      await bcrypt.compare(password, user.password),
      true
    );
  });

  it("Permite iniciar sesion con credenciales correctas", async () => {
    const response = await login().expect(200);

    assert.equal(response.body.status, "success");
    assertNoPassword(response.body);
    assert.ok(getCookie(response));
  });

  it("Rechaza una contrasena incorrecta sin devolver HTTP 500", async () => {
    const response = await login({
      password: "Incorrecta-123!"
    }).expect(401);

    assertNoPassword(response.body);
    assert.equal(response.headers["set-cookie"], undefined);
  });

  it("Rechaza el login de un usuario inexistente", async () => {
    const response = await login({
      email: `${prefix}-missing@example.com`
    }).expect(401);

    assertNoPassword(response.body);
    assert.equal(response.headers["set-cookie"], undefined);
  });

  it("Emite una cookie JWT HttpOnly y SameSite Lax", async () => {
    const response = await login().expect(200);

    const cookie = response.headers["set-cookie"].find(
      value => value.startsWith("currentUser=")
    );

    assert.ok(cookie);
    assert.match(cookie, /;\s*HttpOnly/i);
    assert.match(cookie, /;\s*SameSite=Lax/i);
    assert.match(cookie, /;\s*Max-Age=3600/i);
  });

  it("Devuelve el usuario autenticado sin datos sensibles", async () => {
    const authenticated = await login().expect(200);

    const response = await request(app)
      .get("/api/sessions/current")
      .set("Cookie", getCookie(authenticated))
      .expect(200);

    assert.equal(response.body.status, "success");
    assert.equal(response.body.payload.email, email);
    assert.equal(response.body.payload.role, "USER");
    assert.equal(response.body.payload.first_name, "Demo");
    assert.equal(response.body.payload.last_name, "ShipNow");
    assertNoPassword(response.body);
  });

  it("Rechaza current sin autenticacion", async () => {
    await request(app)
      .get("/api/sessions/current")
      .expect(401);
  });

  it("Rechaza current con un JWT invalido", async () => {
    await request(app)
      .get("/api/sessions/current")
      .set("Cookie", "currentUser=token-invalido")
      .expect(401);
  });

  it("Impide acceder a usuarios con un rol USER", async () => {
    const authenticated = await login().expect(200);

    await request(app)
      .get("/api/users")
      .set("Cookie", getCookie(authenticated))
      .expect(403);
  });

  it("Elimina la cookie al cerrar sesion", async () => {
    const agent = request.agent(app);

    await agent
      .post("/api/sessions/login")
      .send(credentials)
      .expect(200);

    await agent
      .get("/api/sessions/current")
      .expect(200);

    const response = await agent
      .post("/api/sessions/logout")
      .expect(200);

    const cookies = response.headers["set-cookie"] || [];

    assert.ok(
      cookies.some(value => value.startsWith("currentUser=;"))
    );

    await agent
      .get("/api/sessions/current")
      .expect(401);
  });
});
