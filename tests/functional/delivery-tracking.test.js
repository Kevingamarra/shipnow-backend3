import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";
import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

import { describe, it, before, after, beforeEach }
  from "mocha";

import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import assert from "node:assert/strict";

import {
  ROLES,
  DELIVERY_STATUS as S
} from "../../src/constants/index.js";

import repository from
  "../../src/repositories/deliveries.repository.js";

describe("Delivery tracking and history", function () {
  this.timeout(15000);

  const suffix =
    new mongoose.Types.ObjectId().toString();

  const actors = {};
  const cookies = {};
  const userIds = [];

  let order;
  let delivery;

  const prefix = "/api/deliveries";

  const summaryKeys = [
    "_id",
    "trackingCode",
    "status",
    "estimatedDeliveryAt",
    "shippedAt",
    "deliveredAt",
    "cancelledAt",
    "createdAt"
  ].sort();

  async function createActor(name, role) {
    assertTestDatabase();

    const user = await User.create({
      first_name: name,
      last_name: "TrackingTest",
      email: `${name}-${suffix}@example.com`,
      password: "TrackingTest123!",
      role
    });

    userIds.push(user._id);

    actors[name] = user;

    cookies[name] =
      "currentUser=" + generateToken(user);
  }

  function get(path, authCookie) {
    assertTestDatabase();

    const operation = request(app).get(path);

    if (authCookie) {
      operation.set("Cookie", authCookie);
    }

    return operation;
  }

  function tracking(
    authCookie = cookies.admin,
    code = delivery.trackingCode
  ) {
    return get(
      `${prefix}/tracking/${encodeURIComponent(code)}`,
      authCookie
    );
  }

  function history(
    authCookie = cookies.admin,
    id = delivery._id
  ) {
    return get(
      `${prefix}/${encodeURIComponent(id)}/history`,
      authCookie
    );
  }

  async function persisted() {
    assertTestDatabase();

    return Delivery.findById(
      delivery._id
    ).lean();
  }

  async function reject(operation, status, code) {
    const before = await persisted();

    const response = await operation();

    expect(response.status).to.equal(status);
    expect(response.body.status).to.equal("error");
    expect(response.body.code).to.equal(code);

    expect(response.body).not.to.have.property(
      "payload"
    );

    assert.deepEqual(
      await persisted(),
      before
    );

    return response;
  }

  function success(response) {
    expect(response.status).to.equal(200);
    expect(response.body.status).to.equal("success");
    expect(response.body).to.have.property("payload");

    return response.body.payload;
  }

  async function move(
    status,
    authCookie = cookies.admin
  ) {
    assertTestDatabase();

    const response = await request(app)
      .patch(`${prefix}/${delivery._id}/status`)
      .set("Cookie", authCookie)
      .send({
        status,
        notes: "Nota privada de tracking",
        location: "Deposito interno"
      });

    expect(response.status).to.equal(200);
  }

  async function prepare() {
    await move(S.CONFIRMED);
    await move(S.PREPARING);
  }

  async function complete() {
    await prepare();

    await move(S.IN_TRANSIT, cookies.driver);

    await move(
      S.OUT_FOR_DELIVERY,
      cookies.driver
    );

    await move(S.DELIVERED, cookies.driver);
  }

  before(async () => {
    assertTestDatabase();

    for (const [name, role] of [
      ["admin", ROLES.ADMIN],
      ["customer", ROLES.USER],
      ["otherCustomer", ROLES.USER],
      ["driver", ROLES.DRIVER],
      ["otherDriver", ROLES.DRIVER],
      ["organizer", ROLES.ORGANIZER],
      ["revoked", ROLES.ADMIN],
      ["removed", ROLES.ADMIN]
    ]) {
      await createActor(name, role);
    }

    await User.updateOne(
      { _id: actors.revoked._id },
      { $set: { role: ROLES.USER } }
    );

    await User.deleteOne({
      _id: actors.removed._id
    });

    order = await Order.create({
      user: actors.customer._id,
      products: [],
      status: "PENDING",
      priority: "MEDIUM",
      total: 100
    });
  });

  beforeEach(async () => {
    assertTestDatabase();

    const response = await request(app)
      .post(prefix)
      .set("Cookie", cookies.admin)
      .send({
        order: String(order._id),
        driver: String(actors.driver._id)
      });

    expect(response.status).to.equal(201);

    delivery = response.body.payload;
  });

  after(async () => {
    assertTestDatabase();

    if (order) {
      await Delivery.deleteMany({
        order: order._id
      });

      await Order.deleteOne({
        _id: order._id
      });
    }

    if (userIds.length) {
      await User.deleteMany({
        _id: { $in: userIds }
      });
    }
  });

  // GRUPO 1: CONSULTAS Y CONTRATOS (10)

  for (const role of [
    "admin", "driver", "customer"
  ]) {
    it(`Tracking autorizado: ${role}`, async () => {
      const payload = success(
        await tracking(cookies[role])
      );

      expect(payload._id).to.equal(delivery._id);

      expect(payload.trackingCode).to.equal(
        delivery.trackingCode
      );

      expect(payload.status).to.equal(S.PENDING);

      assert.deepEqual(
        Object.keys(payload).sort(),
        summaryKeys
      );
    });
  }

  for (const role of [
    "admin", "driver", "customer"
  ]) {
    it(`Historial autorizado: ${role}`, async () => {
      const payload = success(
        await history(cookies[role])
      );

      expect(payload.historyAvailable).to.equal(true);
      expect(payload.totalEvents).to.equal(1);
      expect(payload.history).to.have.length(1);

      expect(payload.history[0].status).to.equal(
        S.PENDING
      );

      expect(payload.history[0].previousStatus)
        .to.equal(null);

      assert.deepEqual(
        Object.keys(payload).sort(),
        [
          ...summaryKeys,
          "historyAvailable",
          "totalEvents",
          "history"
        ].sort()
      );
    });
  }

  it("Tracking refleja transiciones reales", async () => {
    await prepare();

    const payload = success(
      await tracking(cookies.customer)
    );

    expect(payload.status).to.equal(S.PREPARING);
  });

  it("Historial refleja transiciones reales", async () => {
    await prepare();

    const payload = success(await history());

    assert.deepEqual(
      payload.history.map(event => event.status),
      [S.PENDING, S.CONFIRMED, S.PREPARING]
    );

    expect(payload.totalEvents).to.equal(3);
  });

  it("Tracking de envio entregado", async () => {
    await complete();

    const payload = success(
      await tracking(cookies.customer)
    );

    expect(payload.status).to.equal(S.DELIVERED);
    expect(payload.deliveredAt).to.be.a("string");
    expect(payload.shippedAt).to.be.a("string");
  });

  it("Historial de ciclo logistico completo", async () => {
    await complete();

    const payload = success(
      await history(cookies.customer)
    );

    assert.deepEqual(
      payload.history.map(event => event.status),
      [
        S.PENDING,
        S.CONFIRMED,
        S.PREPARING,
        S.IN_TRANSIT,
        S.OUT_FOR_DELIVERY,
        S.DELIVERED
      ]
    );

    expect(payload.totalEvents).to.equal(6);
  });

  // GRUPO 2: PRIVACIDAD (8)

  it("ADMIN recibe identidad del actor", async () => {
    await move(S.CONFIRMED);

    const payload = success(await history());

    expect(payload.history[1].changedBy).to.equal(
      String(actors.admin._id)
    );
  });

  it("ADMIN recibe notas y ubicacion", async () => {
    await move(S.CONFIRMED);

    const payload = success(await history());

    expect(payload.history[1].notes).to.equal(
      "Nota privada de tracking"
    );

    expect(payload.history[1].location).to.equal(
      "Deposito interno"
    );
  });

  it("DRIVER recibe informacion operativa", async () => {
    await move(S.CONFIRMED);

    const payload = success(
      await history(cookies.driver)
    );

    expect(payload.history[1].notes).to.equal(
      "Nota privada de tracking"
    );

    expect(payload.history[1].location).to.equal(
      "Deposito interno"
    );
  });

  it("DRIVER no recibe identidad del actor", async () => {
    const payload = success(
      await history(cookies.driver)
    );

    for (const event of payload.history) {
      expect(event).not.to.have.property("changedBy");
    }
  });

  it("USER recibe campos exactos permitidos", async () => {
    await move(S.CONFIRMED);

    const payload = success(
      await history(cookies.customer)
    );

    for (const event of payload.history) {
      assert.deepEqual(
        Object.keys(event).sort(),
        ["occurredAt", "previousStatus", "status"]
      );
    }
  });

  it("USER no recibe notas ni ubicacion", async () => {
    await move(S.CONFIRMED);

    const response = await history(cookies.customer);

    success(response);

    const serialized = JSON.stringify(response.body);

    expect(serialized).not.to.include(
      "Nota privada de tracking"
    );

    expect(serialized).not.to.include(
      "Deposito interno"
    );
  });

  it("Tracking excluye campos internos", async () => {
    const payload = success(await tracking());

    for (const field of [
      "__v", "proofs", "order", "driver",
      "updatedAt", "trackingHistory", "password"
    ]) {
      expect(payload).not.to.have.property(field);
    }
  });

  it("Historial excluye campos internos", async () => {
    const payload = success(await history());

    for (const field of [
      "__v", "proofs", "order", "driver",
      "updatedAt", "trackingHistory", "password"
    ]) {
      expect(payload).not.to.have.property(field);
    }
  });

  // GRUPO 3: AUTENTICACION Y AUTORIZACION (16)

  for (const [name, read] of [
    ["tracking", tracking],
    ["history", history]
  ]) {
    it(`${name}: sin JWT`, async () => {
      await reject(
        () => read(null),
        401,
        "UNAUTHORIZED"
      );
    });

    it(`${name}: JWT invalido`, async () => {
      await reject(
        () => read("currentUser=invalid"),
        401,
        "UNAUTHORIZED"
      );
    });

    it(`${name}: JWT expirado`, async () => {
      const token = jwt.sign(
        {
          id: String(actors.admin._id),
          email: actors.admin.email,
          role: ROLES.ADMIN
        },
        process.env.JWT_SECRET,
        { expiresIn: -60 }
      );

      await reject(
        () => read("currentUser=" + token),
        401,
        "UNAUTHORIZED"
      );
    });

    it(`${name}: ORGANIZER`, async () => {
      await reject(
        () => read(cookies.organizer),
        403,
        "FORBIDDEN"
      );
    });

    it(`${name}: DRIVER no asignado`, async () => {
      await reject(
        () => read(cookies.otherDriver),
        404,
        "RESOURCE_NOT_FOUND"
      );
    });

    it(`${name}: USER no propietario`, async () => {
      await reject(
        () => read(cookies.otherCustomer),
        404,
        "RESOURCE_NOT_FOUND"
      );
    });

    it(`${name}: rol revocado`, async () => {
      await reject(
        () => read(cookies.revoked),
        403,
        "FORBIDDEN"
      );
    });

    it(`${name}: usuario eliminado`, async () => {
      await reject(
        () => read(cookies.removed),
        401,
        "UNAUTHORIZED"
      );
    });
  }

  // GRUPO 4: VALIDACION DE PARAMETROS (8)

  it("Tracking normaliza minusculas", async () => {
    const payload = success(
      await tracking(
        cookies.customer,
        delivery.trackingCode.toLowerCase()
      )
    );

    expect(payload.trackingCode).to.equal(
      delivery.trackingCode
    );
  });

  it("Tracking normaliza espacios", async () => {
    const payload = success(
      await tracking(
        cookies.customer,
        "  " + delivery.trackingCode + "  "
      )
    );

    expect(payload.trackingCode).to.equal(
      delivery.trackingCode
    );
  });

  for (const code of [
    "invalid",
    "SN-123",
    "SN-ZZZZZZZZZZZZZZZZ"
  ]) {
    it(`Tracking invalido: ${code}`, async () => {
      await reject(
        () => tracking(cookies.admin, code),
        400,
        "VALIDATION_ERROR"
      );
    });
  }

  it("Tracking inexistente", async () => {
    const code = "SN-0000000000000000";

    assert.equal(
      await Delivery.countDocuments({
        trackingCode: code
      }),
      0
    );

    await reject(
      () => tracking(cookies.admin, code),
      404,
      "RESOURCE_NOT_FOUND"
    );
  });

  it("Historial con ID invalido", async () => {
    await reject(
      () => history(cookies.admin, "invalid"),
      400,
      "VALIDATION_ERROR"
    );
  });

  it("Historial con ID inexistente", async () => {
    await reject(
      () => history(
        cookies.admin,
        String(new mongoose.Types.ObjectId())
      ),
      404,
      "RESOURCE_NOT_FOUND"
    );
  });

  // GRUPO 5: COMPATIBILIDAD E INTEGRIDAD (8)

  it("Historial antiguo ausente", async () => {
    await Delivery.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(delivery._id) },
      { $unset: { trackingHistory: "" } }
    );

    const payload = success(
      await history(cookies.customer)
    );

    expect(payload.historyAvailable).to.equal(false);
    expect(payload.totalEvents).to.equal(0);
    expect(payload.history).to.deep.equal([]);
  });

  it("Historial antiguo vacio", async () => {
    await Delivery.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(delivery._id) },
      { $set: { trackingHistory: [] } }
    );

    const payload = success(await history());

    expect(payload.historyAvailable).to.equal(false);
    expect(payload.history).to.deep.equal([]);
  });

  it("Historial antiguo null", async () => {
    await Delivery.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(delivery._id) },
      { $set: { trackingHistory: null } }
    );

    const payload = success(await history());

    expect(payload.historyAvailable).to.equal(false);
    expect(payload.totalEvents).to.equal(0);
  });

  it("Envio antiguo sin codigo de tracking", async () => {
    await Delivery.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(delivery._id) },
      {
        $unset: {
          trackingCode: "",
          trackingHistory: ""
        }
      }
    );

    const payload = success(await history());

    expect(payload.trackingCode).to.equal(null);
    expect(payload.historyAvailable).to.equal(false);
  });

  it("Historial incompatible con estado actual", async () => {
    await Delivery.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(delivery._id) },
      { $set: { status: S.CONFIRMED } }
    );

    await reject(
      () => history(),
      409,
      "RESOURCE_CONFLICT"
    );
  });

  it("Historial invertido rechazado", async () => {
    await prepare();

    const current = await persisted();

    await Delivery.collection.updateOne(
      { _id: current._id },
      {
        $set: {
          trackingHistory:
            [...current.trackingHistory].reverse()
        }
      }
    );

    await reject(
      () => history(),
      409,
      "RESOURCE_CONFLICT"
    );
  });

  it("Estado almacenado invalido rechazado", async () => {
    await Delivery.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(delivery._id) },
      { $set: { status: "UNKNOWN" } }
    );

    await reject(
      () => tracking(),
      409,
      "RESOURCE_CONFLICT"
    );
  });

  it("Autoriza antes de revelar inconsistencias", async () => {
    await Delivery.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(delivery._id) },
      { $set: { status: "UNKNOWN" } }
    );

    await reject(
      () => history(cookies.otherCustomer),
      404,
      "RESOURCE_NOT_FOUND"
    );
  });

  // GRUPO 6: PERSISTENCIA Y ERRORES (6)

  it("Tracking no modifica persistencia", async () => {
    const before = await persisted();

    success(await tracking());

    assert.deepEqual(
      await persisted(),
      before
    );
  });

  it("Historial no modifica persistencia", async () => {
    const before = await persisted();

    success(await history());

    assert.deepEqual(
      await persisted(),
      before
    );
  });

  it("Historial mantiene orden cronologico", async () => {
    await complete();

    const payload = success(await history());

    const timestamps = payload.history.map(
      event => Date.parse(event.occurredAt)
    );

    assert(timestamps.every(Number.isFinite));

    for (let i = 1; i < timestamps.length; i++) {
      assert(timestamps[i] >= timestamps[i - 1]);
    }
  });

  it("Consulta individual anterior conservada", async () => {
    const payload = success(
      await get(
        `${prefix}/${delivery._id}`,
        cookies.customer
      )
    );

    expect(payload._id).to.equal(delivery._id);
    expect(payload.order).to.equal(String(order._id));
    expect(payload.driver).to.equal(
      String(actors.driver._id)
    );
  });

  for (const [method, read] of [
    ["getTrackingSummaryByCode", tracking],
    ["getTrackingHistoryById", history]
  ]) {
    it(`${method}: error interno protegido`, async () => {
      const original = repository[method];

      try {
        repository[method] = async () => {
          throw new Error("private-tracking-error-marker");
        };

        const response = await reject(
          () => read(cookies.admin),
          500,
          "INTERNAL_ERROR"
        );

        expect(
          JSON.stringify(response.body)
        ).not.to.include(
          "private-tracking-error-marker"
        );
      } finally {
        repository[method] = original;
      }
    });
  }
});
