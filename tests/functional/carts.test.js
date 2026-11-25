import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import app from "../../src/app.js";
import Cart from "../../src/models/Cart.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);

describe("Carritos - pruebas funcionales", function () {
  const cartIds = [];

  before(async function () {
    assertTestDatabase();

    for (let i = 0; i < 3; i++) {
      const cart = await Cart.create({ products: [] });
      cartIds.push(cart._id);
    }
  });

  after(async function () {
    assertTestDatabase();
    await Cart.deleteMany({ _id: { $in: cartIds } });
  });

  it("GET /api/carts aplica paginacion predeterminada", async function () {
    const response = await api.get("/api/carts");
    const total = await Cart.countDocuments();

    expect(response.status).to.equal(200);
    expect(response.body.status).to.equal("success");
    expect(response.body.payload).to.be.an("array");
    expect(response.body.payload.length).to.be.at.most(10);
    expect(response.body.pagination.page).to.equal(1);
    expect(response.body.pagination.limit).to.equal(10);
    expect(response.body.pagination.total).to.equal(total);
    expect(response.body.pagination.totalPages).to.equal(Math.ceil(total / 10));
  });

  it("GET /api/carts respeta el limite solicitado", async function () {
    const response = await api.get("/api/carts?page=1&limit=1");

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.have.lengthOf(1);
    expect(response.body.pagination.hasPrevPage).to.equal(false);
    expect(response.body.pagination.hasNextPage).to.equal(true);
  });

  it("GET /api/carts devuelve paginas diferentes", async function () {
    const first = await api.get("/api/carts?page=1&limit=1");
    const second = await api.get("/api/carts?page=2&limit=1");

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);
    expect(first.body.payload[0]._id)
      .not.to.equal(second.body.payload[0]._id);
    expect(second.body.pagination.hasPrevPage).to.equal(true);
  });

  it("GET /api/carts rechaza paginas invalidas", async function () {
    for (const page of ["0", "-1", "1.5", "abc", "10001"]) {
      const response = await api.get("/api/carts").query({ page });

      expect(response.status).to.equal(400);
      expect(response.body.code).to.equal("BAD_REQUEST");
    }
  });

  it("GET /api/carts rechaza limites invalidos", async function () {
    for (const limit of ["0", "-1", "1.5", "abc", "101"]) {
      const response = await api.get("/api/carts").query({ limit });

      expect(response.status).to.equal(400);
      expect(response.body.code).to.equal("BAD_REQUEST");
    }
  });

  it("GET /api/carts/:cid conserva la consulta individual", async function () {
    const response = await api.get("/api/carts/" + cartIds[0]);

    expect(response.status).to.equal(200);
    expect(response.body.payload._id).to.equal(cartIds[0].toString());
    expect(response.body.payload.products).to.be.an("array");
  });
});
