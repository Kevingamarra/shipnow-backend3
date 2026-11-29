import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";

import app from "../../src/app.js";
import spec from "../../src/config/swagger.config.js";

import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";

import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);

describe("Swagger - contratos HTTP reales", function () {
  const id = "507f1f77bcf86cd799439011";

  const operations = [
    ["get", "/api/deliveries", "/api/deliveries"],
    ["post", "/api/deliveries", "/api/deliveries"],
    ["get", "/api/deliveries/{id}", `/api/deliveries/${id}`],
    ["patch", "/api/deliveries/{id}", `/api/deliveries/${id}`],
    ["delete", "/api/deliveries/{id}", `/api/deliveries/${id}`],
    ["patch", "/api/deliveries/{id}/status",
      `/api/deliveries/${id}/status`],
    ["patch", "/api/deliveries/{id}/cancel",
      `/api/deliveries/${id}/cancel`],
    ["get", "/api/deliveries/{id}/history",
      `/api/deliveries/${id}/history`],
    ["get", "/api/deliveries/tracking/{code}",
      "/api/deliveries/tracking/SN-A1B2C3D4E5F60718"],
    ["post", "/api/deliveries/{id}/proof",
      `/api/deliveries/${id}/proof`]
  ];

  for (const [method, documented, actual] of operations) {
    it(method.toUpperCase() + " " + documented +
      " cumple contrato 401", async function () {
      const response = await api[method](actual);

      expect(response.status).to.equal(401);

      expect(response.body).to.have.all.keys(
        "status", "code", "message"
      );

      expect(response.body.code).to.equal("UNAUTHORIZED");

      expect(
        spec.paths[documented][method].responses["401"]
      ).to.exist;
    });
  }

  it("Swagger UI permanece disponible", async function () {
    const response = await api.get("/api/docs/");

    expect(response.status).to.equal(200);
    expect(response.text).to.include("swagger-ui");
  });

  it("Expone documento OpenAPI JSON", async function () {
    const response = await api.get(
      "/api/docs/openapi.json"
    );

    expect(response.status).to.equal(200);
    expect(response.body.openapi).to.equal("3.0.3");
    expect(response.body).to.deep.equal(
      JSON.parse(JSON.stringify(spec))
    );

    expect(response.headers["cache-control"])
      .to.equal("no-store");
  });

  it("Swagger UI incluye tracking y comprobantes", async function () {
    const response = await api.get(
      "/api/docs/swagger-ui-init.js"
    );

    expect(response.status).to.equal(200);

    for (const route of [
      "/api/deliveries/{id}/proof",
      "/api/deliveries/{id}/history",
      "/api/deliveries/tracking/{code}",
      "/api/deliveries/{id}/cancel"
    ]) {
      expect(response.text).to.include(route);
    }
  });
});

describe("ShipNow - flujo integral de entrega", function () {
  let admin;
  let customer;
  let driver;
  let order;

  const userIds = [];
  const deliveryIds = [];

  const cookie = user =>
    "currentUser=" + generateToken(user);

  before(async function () {
    assertTestDatabase();

    async function createUser(role) {
      const user = await User.create({
        first_name: "Integration",
        last_name: "Test",
        email: `${new mongoose.Types.ObjectId()}@example.test`,
        password: "test-password",
        role
      });

      userIds.push(user._id);
      return user;
    }

    admin = await createUser("ADMIN");
    customer = await createUser("USER");
    driver = await createUser("DRIVER");

    order = await Order.create({
      user: customer._id,
      products: [],
      status: "PENDING",
      total: 1000
    });
  });

  after(async function () {
    assertTestDatabase();

    await Delivery.deleteMany({
      _id: { $in: deliveryIds }
    });

    if (order) {
      await Order.deleteOne({ _id: order._id });
    }

    await User.deleteMany({
      _id: { $in: userIds }
    });
  });

  it("Crea, actualiza, entrega y consulta tracking", async function () {
    const creation = await api
      .post("/api/deliveries")
      .set("Cookie", cookie(admin))
      .send({
        order: String(order._id),
        driver: String(driver._id)
      });

    expect(creation.status).to.equal(201);

    const id = creation.body.payload._id;

    deliveryIds.push(id);

    const code = creation.body.payload.trackingCode;

    expect(code).to.match(/^SN-[A-F0-9]{16}$/);

    const update = await api
      .patch(`/api/deliveries/${id}`)
      .set("Cookie", cookie(admin))
      .send({
        estimatedDeliveryAt: new Date(
          Date.now() + 86400000
        ).toISOString()
      });

    expect(update.status).to.equal(200);

    const transitions = [
      ["CONFIRMED", admin],
      ["PREPARING", admin],
      ["IN_TRANSIT", driver],
      ["OUT_FOR_DELIVERY", driver],
      ["DELIVERED", driver]
    ];

    for (const [status, actor] of transitions) {
      const response = await api
        .patch(`/api/deliveries/${id}/status`)
        .set("Cookie", cookie(actor))
        .send({ status });

      expect(response.status).to.equal(200);
      expect(response.body.payload.status).to.equal(status);
    }

    const tracking = await api
      .get(`/api/deliveries/tracking/${code}`)
      .set("Cookie", cookie(customer));

    expect(tracking.status).to.equal(200);
    expect(tracking.body.payload.status).to.equal("DELIVERED");

    expect(tracking.body.payload.trackingCode).to.equal(code);

    const history = await api
      .get(`/api/deliveries/${id}/history`)
      .set("Cookie", cookie(customer));

    expect(history.status).to.equal(200);
    expect(history.body.payload.historyAvailable).to.equal(true);
    expect(history.body.payload.totalEvents).to.equal(6);

    expect(
      history.body.payload.history.map(event => event.status)
    ).to.deep.equal([
      "PENDING",
      "CONFIRMED",
      "PREPARING",
      "IN_TRANSIT",
      "OUT_FOR_DELIVERY",
      "DELIVERED"
    ]);

    for (const event of history.body.payload.history) {
      expect(event).not.to.have.property("changedBy");
      expect(event).not.to.have.property("notes");
      expect(event).not.to.have.property("location");
    }

    const persisted = await Delivery.findById(id).lean();

    expect(persisted.status).to.equal("DELIVERED");
    expect(persisted.trackingHistory).to.have.lengthOf(6);
    expect(persisted.deliveredAt).to.be.instanceOf(Date);

    const removal = await api
      .delete(`/api/deliveries/${id}`)
      .set("Cookie", cookie(admin));

    expect(removal.status).to.equal(409);
  });

  it("Cancela un envio conservando historial", async function () {
    const creation = await api
      .post("/api/deliveries")
      .set("Cookie", cookie(admin))
      .send({
        order: String(order._id),
        driver: String(driver._id)
      });

    expect(creation.status).to.equal(201);

    const id = creation.body.payload._id;
    deliveryIds.push(id);

    const cancellation = await api
      .patch(`/api/deliveries/${id}/cancel`)
      .set("Cookie", cookie(admin))
      .send({ notes: "Cancelacion de prueba" });

    expect(cancellation.status).to.equal(200);

    const stored = await Delivery.findById(id).lean();

    expect(stored.status).to.equal("CANCELLED");
    expect(stored.trackingHistory).to.have.lengthOf(2);
    expect(stored.cancelledAt).to.be.instanceOf(Date);

    const proof = await api
      .post(`/api/deliveries/${id}/proof`)
      .set("Cookie", cookie(admin))
      .attach("file", Buffer.from("%PDF-1.4\n%%EOF"), {
        filename: "proof.pdf",
        contentType: "application/pdf"
      });

    expect(proof.status).to.equal(409);
  });

  it("Elimina envio pendiente y devuelve 204 sin cuerpo", async function () {
    const creation = await api
      .post("/api/deliveries")
      .set("Cookie", cookie(admin))
      .send({
        order: String(order._id),
        driver: String(driver._id)
      });

    expect(creation.status).to.equal(201);

    const id = creation.body.payload._id;
    deliveryIds.push(id);

    const removal = await api
      .delete(`/api/deliveries/${id}`)
      .set("Cookie", cookie(admin));

    expect(removal.status).to.equal(204);
    expect(removal.text).to.equal("");

    expect(await Delivery.findById(id)).to.equal(null);

    const tracking = await api
      .get(`/api/deliveries/${id}`)
      .set("Cookie", cookie(admin));

    expect(tracking.status).to.equal(404);

    expect(await Order.findById(order._id)).to.exist;
  });
});
