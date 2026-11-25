import deliveriesRepository from "../../src/repositories/deliveries.repository.js";
import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";
import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";
import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);

describe("Entregas - pruebas funcionales", function () {
  const userIds = [];
  const orderIds = [];
  const deliveryIds = [];

  let adminCookie;
  let userCookie;
  let driverCookie;
  let driverId;
  let orderId;

  before(async function () {
    assertTestDatabase();

    const suffix = new mongoose.Types.ObjectId().toString();

    const createUser = async (name, role) => {
      const user = await User.create({
        first_name: name,
        last_name: "Testing",
        email: name.toLowerCase() + "-" + suffix + "@example.com",
        password: "testing-only-not-for-login",
        role
      });

      userIds.push(user._id);
      return user;
    };

    const admin = await createUser("Admin", "ADMIN");
    const user = await createUser("Usuario", "USER");
    const driver = await createUser("DriverUno", "DRIVER");
    const secondDriver = await createUser("DriverDos", "DRIVER");

    adminCookie = "currentUser=" + generateToken(admin);
    userCookie = "currentUser=" + generateToken(user);
    driverCookie = "currentUser=" + generateToken(driver);

    driverId = driver._id.toString();

    const firstOrder = await Order.create({
      user: user._id,
      total: 1500,
      status: "PENDING"
    });

    orderIds.push(firstOrder._id);
    orderId = firstOrder._id.toString();

    const secondOrder = await Order.create({
      user: user._id,
      total: 2500,
      status: "DELIVERED"
    });

    orderIds.push(secondOrder._id);

    const firstDelivery = await Delivery.create({
      order: firstOrder._id,
      driver: driver._id,
      status: "PENDING"
    });

    deliveryIds.push(firstDelivery._id);

    const secondDelivery = await Delivery.create({
      order: secondOrder._id,
      driver: secondDriver._id,
      status: "DELIVERED",
      deliveredAt: new Date()
    });

    deliveryIds.push(secondDelivery._id);
  });

  after(async function () {
    assertTestDatabase();

    await Delivery.deleteMany({ _id: { $in: deliveryIds } });
    await Order.deleteMany({ _id: { $in: orderIds } });
    await User.deleteMany({ _id: { $in: userIds } });
  });

  it("Rechaza entregas sin autenticación", async function () {
    const res = await api.get("/api/deliveries");

    expect(res.status).to.equal(401);
    expect(res.body).to.include({
      status: "error",
      code: "UNAUTHORIZED"
    });
  });

  it("Rechaza un token inválido en entregas", async function () {
    const res = await api.get("/api/deliveries")
      .set("Cookie", "currentUser=token-invalido");

    expect(res.status).to.equal(401);
    expect(res.body.code).to.equal("UNAUTHORIZED");
  });

  it("Rechaza usuarios sin permisos de entregas", async function () {
    const res = await api.get("/api/deliveries")
      .set("Cookie", userCookie);

    expect(res.status).to.equal(403);
    expect(res.body.code).to.equal("FORBIDDEN");
  });

  it("Rechaza repartidores en el listado general", async function () {
    const res = await api.get("/api/deliveries")
      .set("Cookie", driverCookie);

    expect(res.status).to.equal(403);
    expect(res.body.code).to.equal("FORBIDDEN");
  });

  it("Permite consultar entregas a un administrador", async function () {
    const res = await api.get("/api/deliveries")
      .set("Cookie", adminCookie);

    expect(res.status).to.equal(200);
    expect(res.body.status).to.equal("success");
    expect(res.body.payload).to.be.an("array");

    expect(res.body.payload.map(d => d._id)).to.include.members(
      deliveryIds.map(id => id.toString())
    );
  });


  it("Aplica paginación predeterminada de entregas", async function () {
    const res = await api.get("/api/deliveries")
      .set("Cookie", adminCookie);

    expect(res.status).to.equal(200);
    expect(res.body.pagination).to.include({
      page: 1,
      limit: 10
    });

    expect(res.body.payload.length).to.be.at.most(10);

    expect(res.body.pagination.total).to.equal(
      await Delivery.countDocuments({})
    );

    expect(res.body.pagination.totalPages).to.equal(
      Math.ceil(res.body.pagination.total / 10)
    );
  });

  it("Respeta el límite personalizado de entregas", async function () {
    const res = await api.get("/api/deliveries")
      .query({ page: 1, limit: 1 })
      .set("Cookie", adminCookie);

    expect(res.status).to.equal(200);
    expect(res.body.payload).to.have.lengthOf(1);

    expect(res.body.pagination).to.include({
      page: 1,
      limit: 1,
      hasPrevPage: false,
      hasNextPage: true
    });
  });

  it("Devuelve entregas diferentes entre páginas", async function () {
    const first = await api.get("/api/deliveries")
      .query({ page: 1, limit: 1 })
      .set("Cookie", adminCookie);

    const second = await api.get("/api/deliveries")
      .query({ page: 2, limit: 1 })
      .set("Cookie", adminCookie);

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


  it("Filtra entregas por estado", async function () {
    const delivery = await Delivery.findById(deliveryIds[0]).lean();
    const filters = { status: delivery.status };

    const res = await api.get("/api/deliveries")
      .query(filters)
      .set("Cookie", adminCookie);

    expect(res.status).to.equal(200);
    expect(res.body.payload).not.to.be.empty;

    expect(res.body.payload.every(
      d => d.status === delivery.status
    )).to.equal(true);

    expect(res.body.pagination.total).to.equal(
      await Delivery.countDocuments(filters)
    );
  });

  it("Filtra entregas por repartidor", async function () {
    const delivery = await Delivery.findById(deliveryIds[0]).lean();
    const driver = delivery.driver.toString();

    const res = await api.get("/api/deliveries")
      .query({ driver })
      .set("Cookie", adminCookie);

    expect(res.status).to.equal(200);
    expect(res.body.payload).not.to.be.empty;

    expect(res.body.payload.every(
      d => d.driver === driver
    )).to.equal(true);

    expect(res.body.pagination.total).to.equal(
      await Delivery.countDocuments({ driver })
    );
  });

  it("Filtra entregas por pedido", async function () {
    const delivery = await Delivery.findById(deliveryIds[0]).lean();
    const order = delivery.order.toString();

    const res = await api.get("/api/deliveries")
      .query({ order })
      .set("Cookie", adminCookie);

    expect(res.status).to.equal(200);
    expect(res.body.payload).not.to.be.empty;

    expect(res.body.payload.every(
      d => d.order === order
    )).to.equal(true);

    expect(res.body.pagination.total).to.equal(
      await Delivery.countDocuments({ order })
    );
  });

  it("Combina filtros de entregas correctamente", async function () {
    const delivery = await Delivery.findById(deliveryIds[0]).lean();

    const filters = {
      status: delivery.status,
      driver: delivery.driver.toString(),
      order: delivery.order.toString()
    };

    const res = await api.get("/api/deliveries")
      .query({ ...filters, page: 1, limit: 1 })
      .set("Cookie", adminCookie);

    expect(res.status).to.equal(200);
    expect(res.body.payload).to.have.lengthOf(1);

    expect(res.body.payload.every(
      d => d.status === filters.status &&
           d.driver === filters.driver &&
           d.order === filters.order
    )).to.equal(true);

    expect(res.body.pagination).to.include({
      page: 1,
      limit: 1,
      total: await Delivery.countDocuments(filters)
    });
  });


  it("Rechaza parámetros de paginación inválidos en entregas", async function () {
    const invalidQueries = [
      { page: "0" },
      { page: "-1" },
      { page: "1.5" },
      { page: "abc" },
      { page: "10001" },
      { limit: "0" },
      { limit: "-1" },
      { limit: "1.5" },
      { limit: "abc" },
      { limit: "101" }
    ];

    for (const query of invalidQueries) {
      const res = await api.get("/api/deliveries")
        .query(query)
        .set("Cookie", adminCookie);

      expect(res.status).to.equal(400);
      expect(res.body.code).to.equal("BAD_REQUEST");
    }
  });

  it("Rechaza filtros inválidos de entregas", async function () {
    const invalidQueries = [
      { status: "DESCONOCIDO" },
      { driver: "id-invalido" },
      { order: "id-invalido" }
    ];

    for (const query of invalidQueries) {
      const res = await api.get("/api/deliveries")
        .query(query)
        .set("Cookie", adminCookie);

      expect(res.status).to.equal(400);
      expect(res.body.code).to.equal("BAD_REQUEST");
    }
  });


  it("Excluye datos innecesarios del listado de entregas", async function () {
    const res = await api.get("/api/deliveries")
      .set("Cookie", adminCookie);

    expect(res.status).to.equal(200);
    expect(res.body.payload).to.be.an("array").that.is.not.empty;

    for (const delivery of res.body.payload) {
      expect(delivery).to.have.all.keys(
        "_id",
        "order",
        "driver",
        "status",
        "deliveredAt",
        "createdAt",
        "updatedAt"
      );
    }
  });

  it("Devuelve 500 ante un error interno de entregas", async function () {
    const original = deliveriesRepository.getAll;

    try {
      deliveriesRepository.getAll = async () => {
        throw new Error("Fallo simulado de entregas");
      };

      const res = await api.get("/api/deliveries")
        .set("Cookie", adminCookie);

      expect(res.status).to.equal(500);
      expect(res.body.code).to.equal("INTERNAL_ERROR");
    } finally {
      deliveriesRepository.getAll = original;
    }
  });

});
