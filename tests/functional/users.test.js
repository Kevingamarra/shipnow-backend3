import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import app from "../../src/app.js";
import User from "../../src/models/User.js";
import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);
const testUsers = [];

describe("Usuarios - autenticación y autorización", function () {
  let adminCookie;
  let userCookie;
  let adminId;

  before(async function () {

    const suffix = Date.now() + "-" + Math.random().toString(36).slice(2);

    const admin = await User.create({
      first_name: "Admin",
      last_name: "Testing",
      email: "admin-" + suffix + "@shipnow-test.example",
      password: "testing-password",
      role: "ADMIN"
    });
    testUsers.push(admin._id);
    adminId = admin._id.toString();

    const user = await User.create({
      first_name: "Usuario",
      last_name: "Testing",
      email: "user-" + suffix + "@shipnow-test.example",
      password: "testing-password",
      role: "USER"
    });
    testUsers.push(user._id);

    adminCookie = "currentUser=" + generateToken(admin);
    userCookie = "currentUser=" + generateToken(user);
  });

  after(async function () {
    try {
      assertTestDatabase();
      if (testUsers.length) {
        await User.deleteMany({ _id: { $in: testUsers } });
      }
    } finally {
    }
  });

  it("GET /api/users rechaza un usuario sin permisos", async function () {
    const response = await api.get("/api/users").set("Cookie", userCookie);
    expect(response.status).to.equal(403);
    expect(response.body).to.include({ status: "error", code: "FORBIDDEN" });
    expect(response.body.message).to.be.a("string").and.not.empty;
  });

  it("GET /api/users permite el acceso de un administrador", async function () {
    const response = await api.get("/api/users").set("Cookie", adminCookie);
    expect(response.status).to.equal(200);
    expect(response.body.status).to.equal("success");
    expect(response.body.payload).to.be.an("array");
    const admin = response.body.payload.find(user => user._id === adminId);
    expect(admin).to.exist;
    expect(admin.role).to.equal("ADMIN");
    expect(admin).not.to.have.property("password");
  });

  it("GET /api/users rechaza un token inválido", async function () {
    const response = await api.get("/api/users").set("Cookie", "currentUser=token-invalido");
    expect(response.status).to.equal(401);
    expect(response.body).to.include({ status: "error", code: "UNAUTHORIZED" });
  });

  it("Aplica paginación predeterminada", async function () {
    const response = await api
      .get("/api/users")
      .set("Cookie", adminCookie);

    expect(response.status).to.equal(200);
    expect(response.body.pagination).to.include({
      page: 1,
      limit: 10
    });

    expect(response.body.payload.length).to.be.at.most(10);
    expect(response.body.pagination.total).to.be.at.least(2);
    expect(response.body.pagination.totalPages).to.equal(
      Math.ceil(response.body.pagination.total / 10)
    );
  });

  it("Respeta el límite personalizado de usuarios", async function () {
    const response = await api
      .get("/api/users?page=1&limit=1")
      .set("Cookie", adminCookie);

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.have.lengthOf(1);
    expect(response.body.pagination).to.include({
      page: 1,
      limit: 1,
      hasPrevPage: false,
      hasNextPage: true
    });
  });

  it("Devuelve usuarios diferentes entre páginas", async function () {
    const first = await api
      .get("/api/users?page=1&limit=1")
      .set("Cookie", adminCookie);

    const second = await api
      .get("/api/users?page=2&limit=1")
      .set("Cookie", adminCookie);

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);
    expect(first.body.payload).to.have.lengthOf(1);
    expect(second.body.payload).to.have.lengthOf(1);

    expect(first.body.payload[0]._id).not.to.equal(
      second.body.payload[0]._id
    );

    expect(second.body.pagination.hasPrevPage).to.equal(true);
  });

  it("Filtra usuarios por rol", async function () {
    const response = await api
      .get("/api/users?role=ADMIN")
      .set("Cookie", adminCookie);

    expect(response.status).to.equal(200);
    expect(response.body.payload).not.to.be.empty;

    expect(
      response.body.payload.every(user => user.role === "ADMIN")
    ).to.equal(true);

    const total = await User.countDocuments({ role: "ADMIN" });
    expect(response.body.pagination.total).to.equal(total);
  });

  it("Rechaza páginas inválidas", async function () {
    for (const page of ["0", "-1", "1.5", "abc", "10001"]) {
      const response = await api
        .get("/api/users")
        .query({ page })
        .set("Cookie", adminCookie);

      expect(response.status).to.equal(400);
      expect(response.body.code).to.equal("BAD_REQUEST");
    }
  });

  it("Rechaza límites inválidos o superiores a 100", async function () {
    for (const limit of ["0", "-1", "1.5", "abc", "101"]) {
      const response = await api
        .get("/api/users")
        .query({ limit })
        .set("Cookie", adminCookie);

      expect(response.status).to.equal(400);
      expect(response.body.code).to.equal("BAD_REQUEST");
    }
  });

  it("Rechaza filtros de rol inválidos", async function () {
    const response = await api
      .get("/api/users?role=DESCONOCIDO")
      .set("Cookie", adminCookie);

    expect(response.status).to.equal(400);
    expect(response.body.code).to.equal("BAD_REQUEST");
  });

  it("Excluye datos innecesarios del listado de usuarios", async function () {
    const response = await api
      .get("/api/users")
      .set("Cookie", adminCookie);

    expect(response.status).to.equal(200);
    expect(response.body.payload).not.to.be.empty;

    for (const user of response.body.payload) {
      expect(user).to.have.all.keys(
        "_id",
        "first_name",
        "last_name",
        "email",
        "role"
      );

      expect(user).not.to.have.property("password");
      expect(user).not.to.have.property("documents");
      expect(user).not.to.have.property("__v");
    }
  });

});
