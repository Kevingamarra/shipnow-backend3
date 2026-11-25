import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";
import app from "../../src/app.js";
import ordersRepository from "../../src/repositories/orders.repository.js";
import Order from "../../src/models/Order.js";
import User from "../../src/models/User.js";
import Product from "../../src/models/Product.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);
let userId;
let productId;
const createdIds = [];
const testUserIds = [];
const testProductIds = [];

describe("Pedidos - pruebas funcionales", function () {
  let orderId;

  before(async function () {
    assertTestDatabase();

    const uniqueEmail = "orders-test-" + new mongoose.Types.ObjectId().toString() + "@example.com";

    const user = await User.create({
      first_name: "Usuario",
      last_name: "Testing",
      email: uniqueEmail,
      password: "testing-only-not-for-login",
      role: "USER"
    });

    userId = user._id;
    testUserIds.push(userId);

    const product = await Product.create({
      name: "Producto de testing",
      price: 750,
      category: "testing",
      subcat: "functional"
    });

    productId = product._id;
    testProductIds.push(productId);
  });

  after(async function () {
    try {
      assertTestDatabase();
      if (createdIds.length) {
        await Order.deleteMany({ _id: { $in: createdIds } });
      }
      if (testProductIds.length) {
        await Product.deleteMany({ _id: { $in: testProductIds } });
      }
      if (testUserIds.length) {
        await User.deleteMany({ _id: { $in: testUserIds } });
      }
    } finally {
    }
  });

  it("POST /api/orders crea un pedido", async function () {
    const response = await api.post("/api/orders").send({
      user: userId.toString(),
      products: [{ product: productId.toString(), quantity: 2 }],
      total: 1500,
      priority: "HIGH"
    });

    expect(response.status).to.equal(201);
    expect(response.body.status).to.equal("success");
    expect(response.body.payload).to.include.keys("_id", "user", "products", "status", "priority", "total");
    expect(response.body.payload.status).to.equal("PENDING");
    expect(response.body.payload.priority).to.equal("HIGH");
    expect(response.body.payload.total).to.equal(1500);

    orderId = response.body.payload._id;
    createdIds.push(orderId);
  });

  it("GET /api/orders devuelve un listado", async function () {
    const response = await api.get("/api/orders");
    expect(response.status).to.equal(200);
    expect(response.body.status).to.equal("success");
    expect(response.body.payload).to.be.an("array");
    expect(response.body.payload.some(order => order._id === orderId)).to.equal(true);
  });


  it("GET /api/orders devuelve 500 ante un error interno", async function () {
    const originalGetAll = ordersRepository.getAll;

    try {
      ordersRepository.getAll = async () => {
        throw new Error("Fallo simulado de base de datos");
      };

      const response = await api.get("/api/orders");

      expect(response.status).to.equal(500);
      expect(response.body).to.deep.equal({
        status: "error",
        code: "INTERNAL_ERROR",
        message: "Error interno del servidor"
      });
    } finally {
      ordersRepository.getAll = originalGetAll;
    }
  });

  it("GET /api/orders/:id devuelve el pedido creado", async function () {
    const response = await api.get("/api/orders/" + orderId);
    expect(response.status).to.equal(200);
    expect(response.body.payload._id).to.equal(orderId);
    expect(response.body.payload.total).to.equal(1500);
  });

  it("POST /api/orders rechaza datos incompletos", async function () {
    const response = await api.post("/api/orders").send({ total: 100 });
    expect(response.status).to.equal(400);
    expect(response.body).to.include({ status: "error", code: "REQUIRED_FIELDS" });
    expect(response.body.message).to.be.a("string").and.not.empty;
  });

  it("POST /api/orders rechaza cantidades inválidas", async function () {
    const response = await api.post("/api/orders").send({
      user: userId.toString(),
      products: [{ product: productId.toString(), quantity: 0 }],
      total: 100
    });
    expect(response.status).to.equal(400);
    expect(response.body).to.include({ status: "error", code: "BAD_REQUEST" });
  });

  it("GET /api/orders/:id devuelve 404 si no existe", async function () {
    const missingId = new mongoose.Types.ObjectId().toString();
    const response = await api.get("/api/orders/" + missingId);
    expect(response.status).to.equal(404);
    expect(response.body).to.include({ status: "error", code: "ORDER_NOT_FOUND" });
    expect(response.body.message).to.equal("Pedido no encontrado");
  });

  it("GET /api/orders/:id rechaza un ID inválido", async function () {
    const response = await api.get("/api/orders/id-invalido");
    expect(response.status).to.equal(400);
    expect(response.body).to.include({ status: "error", code: "BAD_REQUEST" });
  });

  it("PATCH /api/orders/:id/status actualiza el estado", async function () {
    const response = await api.patch("/api/orders/" + orderId + "/status").send({ status: "CONFIRMED" });
    expect(response.status).to.equal(200);
    expect(response.body.status).to.equal("success");
    expect(response.body.payload.status).to.equal("CONFIRMED");
  });

  it("PATCH /api/orders/:id/status devuelve 404 si no existe", async function () {
    const missingId = new mongoose.Types.ObjectId().toString();

    const response = await api
      .patch("/api/orders/" + missingId + "/status")
      .send({ status: "CONFIRMED" });

    expect(response.status).to.equal(404);
    expect(response.body).to.include({
      status: "error",
      code: "ORDER_NOT_FOUND",
      message: "Pedido no encontrado"
    });
  });

  it("PATCH /api/orders/:id/status rechaza un ID inválido", async function () {
    const response = await api
      .patch("/api/orders/id-invalido/status")
      .send({ status: "CONFIRMED" });

    expect(response.status).to.equal(400);
    expect(response.body).to.include({
      status: "error",
      code: "BAD_REQUEST",
      message: "El ID del pedido no es válido"
    });
  });

  it("PATCH /api/orders/:id/status rechaza estados inválidos", async function () {
    const response = await api.patch("/api/orders/" + orderId + "/status").send({ status: "DESCONOCIDO" });
    expect(response.status).to.equal(400);
    expect(response.body).to.include({ status: "error", code: "BAD_REQUEST" });
  });

  it("Aplica paginación predeterminada de pedidos", async function () {
    const res = await api.get("/api/orders");
    expect(res.status).to.equal(200);
    expect(res.body.pagination).to.include({ page: 1, limit: 10 });
    expect(res.body.payload.length).to.be.at.most(10);
    expect(res.body.pagination.total).to.equal(
      await Order.countDocuments({})
    );
    expect(res.body.pagination.totalPages).to.equal(
      Math.ceil(res.body.pagination.total / 10)
    );
  });

  it("Respeta el límite personalizado de pedidos", async function () {
    const res = await api.get("/api/orders?page=1&limit=1");
    expect(res.status).to.equal(200);
    expect(res.body.payload).to.have.lengthOf(1);
    expect(res.body.pagination).to.include({
      page: 1, limit: 1, hasPrevPage: false
    });
  });

  it("Devuelve pedidos diferentes entre páginas", async function () {
    const extra = await Order.create({
      user: userId,
      products: [{ product: productId, quantity: 1 }],
      total: 750,
      priority: "LOW",
      status: "PENDING"
    });

    createdIds.push(extra._id);

    const first = await api.get("/api/orders?page=1&limit=1");
    const second = await api.get("/api/orders?page=2&limit=1");

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);
    expect(first.body.payload).to.have.lengthOf(1);
    expect(second.body.payload).to.have.lengthOf(1);
    expect(first.body.payload[0]._id).not.to.equal(
      second.body.payload[0]._id
    );
    expect(first.body.pagination.hasNextPage).to.equal(true);
    expect(second.body.pagination.hasPrevPage).to.equal(true);
  });

  it("Filtra pedidos por estado", async function () {
    const res = await api.get("/api/orders?status=CONFIRMED");
    expect(res.status).to.equal(200);
    expect(res.body.payload).not.to.be.empty;
    expect(res.body.payload.every(o => o.status === "CONFIRMED")).to.equal(true);
    expect(res.body.pagination.total).to.equal(
      await Order.countDocuments({ status: "CONFIRMED" })
    );
  });

  it("Filtra pedidos por prioridad", async function () {
    const res = await api.get("/api/orders?priority=HIGH");
    expect(res.status).to.equal(200);
    expect(res.body.payload).not.to.be.empty;
    expect(res.body.payload.every(o => o.priority === "HIGH")).to.equal(true);
    expect(res.body.pagination.total).to.equal(
      await Order.countDocuments({ priority: "HIGH" })
    );
  });


  it("Filtra pedidos por usuario", async function () {
    const res = await api.get("/api/orders")
      .query({ user: userId.toString() });

    expect(res.status).to.equal(200);
    expect(res.body.payload).not.to.be.empty;
    expect(res.body.payload.every(
      o => o.user === userId.toString()
    )).to.equal(true);

    expect(res.body.pagination.total).to.equal(
      await Order.countDocuments({ user: userId })
    );
  });

  it("Combina filtros de pedidos correctamente", async function () {
    const res = await api.get("/api/orders").query({
      status: "CONFIRMED",
      priority: "HIGH",
      user: userId.toString(),
      page: 1,
      limit: 5
    });

    expect(res.status).to.equal(200);
    expect(res.body.payload).not.to.be.empty;

    for (const order of res.body.payload) {
      expect(order.status).to.equal("CONFIRMED");
      expect(order.priority).to.equal("HIGH");
      expect(order.user).to.equal(userId.toString());
    }

    expect(res.body.pagination).to.include({ page: 1, limit: 5 });
    expect(res.body.pagination.total).to.equal(
      await Order.countDocuments({
        status: "CONFIRMED",
        priority: "HIGH",
        user: userId
      })
    );
  });

  it("Rechaza parámetros de paginación inválidos en pedidos", async function () {
    for (const query of [
      { page: "0" },
      { page: "-1" },
      { page: "1.5" },
      { page: "10001" },
      { limit: "0" },
      { limit: "-1" },
      { limit: "abc" },
      { limit: "101" }
    ]) {
      const res = await api.get("/api/orders").query(query);
      expect(res.status).to.equal(400);
      expect(res.body.code).to.equal("BAD_REQUEST");
    }
  });

  it("Rechaza filtros inválidos de pedidos", async function () {
    for (const query of [
      { status: "DESCONOCIDO" },
      { priority: "URGENTE" },
      { user: "id-invalido" }
    ]) {
      const res = await api.get("/api/orders").query(query);
      expect(res.status).to.equal(400);
      expect(res.body.code).to.equal("BAD_REQUEST");
    }
  });

  it("Excluye datos innecesarios del listado de pedidos", async function () {
    const res = await api.get("/api/orders");

    expect(res.status).to.equal(200);
    expect(res.body.payload).not.to.be.empty;

    for (const order of res.body.payload) {
      expect(order).to.have.all.keys(
        "_id", "user", "status", "priority",
        "total", "createdAt", "updatedAt"
      );

      expect(order).not.to.have.property("products");
      expect(order).not.to.have.property("proofs");
      expect(order).not.to.have.property("__v");
    }

    const detail = await api.get("/api/orders/" + orderId);
    expect(detail.status).to.equal(200);
    expect(detail.body.payload.products).to.be.an("array");
    expect(detail.body.payload.proofs).to.be.an("array");
  });

});
