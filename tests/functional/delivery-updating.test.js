import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";
import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

import {
  describe,
  it,
  before,
  after,
  beforeEach
} from "mocha";

import { expect } from "chai";
import assert from "node:assert/strict";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

import {
  DELIVERY_STATUS as S,
  ORDER_STATUS,
  ROLES
} from "../../src/constants/index.js";

import repository from
  "../../src/repositories/deliveries.repository.js";

import {
  validateTrackingHistory
} from "../../src/utils/trackingValidation.js";

const api = request(app);

describe("Actualizacion segura de envios", function () {
  this.timeout(15000);

  const users = {};
  const userIds = [];
  const deliveryIds = [];

  let order;
  let delivery;
  let adminCookie;

  const oid = () =>
    new mongoose.Types.ObjectId().toString();

  const cookie = user =>
    "currentUser=" + generateToken(user);

  const estimate = () =>
    new Date(Date.now() + 86400000).toISOString();

  async function createUser(name, role) {
    assertTestDatabase();

    const user = await User.create({
      first_name: name,
      last_name: "UpdateTest",
      email: `${name}-${oid()}@example.com`,
      password: "testing-only-not-for-login",
      role
    });

    userIds.push(user._id);

    return user;
  }

  async function patch(
    body,
    authCookie = adminCookie,
    id = delivery._id
  ) {
    assertTestDatabase();

    let operation = api.patch(
      "/api/deliveries/" + id
    );

    if (authCookie !== null) {
      operation = operation.set(
        "Cookie",
        authCookie
      );
    }

    return operation.send(body);
  }

  async function persisted() {
    assertTestDatabase();

    return Delivery.findById(
      delivery._id
    ).lean();
  }

  async function setState(status) {
    assertTestDatabase();

    await Delivery.updateOne(
      { _id: delivery._id },
      { $set: { status } }
    );
  }

  async function reject(
    body,
    status,
    code,
    authCookie = adminCookie,
    id = delivery._id
  ) {
    const previous = await persisted();

    const res = await patch(
      body,
      authCookie,
      id
    );

    expect(res.status).to.equal(status);
    expect(res.body.status).to.equal("error");
    expect(res.body.code).to.equal(code);
    expect(res.body).not.to.have.property("payload");

    assert.deepEqual(
      await persisted(),
      previous
    );

    return res;
  }

  before(async () => {
    assertTestDatabase();

    users.admin = await createUser(
      "admin",
      ROLES.ADMIN
    );

    users.customer = await createUser(
      "customer",
      ROLES.USER
    );

    users.driver = await createUser(
      "driver",
      ROLES.DRIVER
    );

    users.secondDriver = await createUser(
      "secondDriver",
      ROLES.DRIVER
    );

    users.organizer = await createUser(
      "organizer",
      ROLES.ORGANIZER
    );

    users.revokedAdmin = await createUser(
      "revokedAdmin",
      ROLES.ADMIN
    );

    adminCookie = cookie(users.admin);

    order = await Order.create({
      user: users.customer._id,
      products: [],
      status: ORDER_STATUS.PENDING,
      total: 1000
    });
  });

  beforeEach(async () => {
    assertTestDatabase();

    const res = await api
      .post("/api/deliveries")
      .set("Cookie", adminCookie)
      .send({
        order: String(order._id),
        driver: String(users.driver._id)
      });

    if (res.body?.payload?._id) {
      deliveryIds.push(res.body.payload._id);
    }

    expect(res.status).to.equal(201);

    delivery = await Delivery.findById(
      res.body.payload._id
    ).lean();

    expect(delivery).not.to.equal(null);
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

    await Delivery.deleteMany({
      _id: { $in: deliveryIds }
    });

    await User.deleteMany({
      _id: { $in: userIds }
    });
  });

  // GRUPO 1: PERSISTENCIA E INTEGRIDAD

  it("01 - Actualiza repartidor en MongoDB", async () => {
    const res = await patch({
      driver: String(users.secondDriver._id)
    });

    expect(res.status).to.equal(200);
    expect(res.body.status).to.equal("success");

    expect(res.body.payload.driver).to.equal(
      String(users.secondDriver._id)
    );

    const stored = await persisted();

    expect(String(stored.driver)).to.equal(
      String(users.secondDriver._id)
    );

    expect(stored.__v).to.equal(
      delivery.__v + 1
    );
  });

  it("02 - Actualiza fecha estimada", async () => {
    const date = estimate();

    const res = await patch({
      estimatedDeliveryAt: date
    });

    expect(res.status).to.equal(200);

    expect(
      res.body.payload.estimatedDeliveryAt
    ).to.equal(date);

    expect(
      (await persisted()).estimatedDeliveryAt.toISOString()
    ).to.equal(date);
  });

  it("03 - Elimina fecha estimada", async () => {
    const first = await patch({
      estimatedDeliveryAt: estimate()
    });

    expect(first.status).to.equal(200);

    const res = await patch({
      estimatedDeliveryAt: null
    });

    expect(res.status).to.equal(200);

    expect(
      res.body.payload.estimatedDeliveryAt
    ).to.equal(null);

    expect(
      (await persisted()).estimatedDeliveryAt
    ).to.equal(null);
  });

  it("04 - Actualiza ambos campos atomicamente", async () => {
    const date = estimate();

    const res = await patch({
      driver: String(users.secondDriver._id),
      estimatedDeliveryAt: date
    });

    expect(res.status).to.equal(200);

    const stored = await persisted();

    expect(String(stored.driver)).to.equal(
      String(users.secondDriver._id)
    );

    expect(
      stored.estimatedDeliveryAt.toISOString()
    ).to.equal(date);

    expect(stored.__v).to.equal(
      delivery.__v + 1
    );
  });

  it("05 - Conserva tracking e historial", async () => {
    const res = await patch({
      driver: String(users.secondDriver._id),
      estimatedDeliveryAt: estimate()
    });

    expect(res.status).to.equal(200);

    const stored = await persisted();

    for (const field of [
      "_id",
      "order",
      "status",
      "trackingCode",
      "trackingHistory",
      "proofs",
      "createdAt",
      "shippedAt",
      "deliveredAt",
      "cancelledAt"
    ]) {
      assert.deepEqual(
        stored[field],
        delivery[field]
      );
    }

    expect(
      validateTrackingHistory(
        stored.trackingHistory,
        stored.status,
        stored.createdAt
      )
    ).to.equal(true);
  });

  it("06 - Protege campos internos de respuesta", async () => {
    const res = await patch({
      estimatedDeliveryAt: estimate()
    });

    expect(res.status).to.equal(200);

    expect(
      Object.keys(res.body.payload).sort()
    ).to.deep.equal([
      "_id",
      "order",
      "driver",
      "status",
      "trackingCode",
      "estimatedDeliveryAt",
      "shippedAt",
      "deliveredAt",
      "cancelledAt",
      "createdAt",
      "updatedAt"
    ].sort());
  });

  it("07 - GET refleja la nueva asignacion", async () => {
    const res = await patch({
      driver: String(users.secondDriver._id)
    });

    expect(res.status).to.equal(200);

    const oldDriver = await api
      .get("/api/deliveries/" + delivery._id)
      .set("Cookie", cookie(users.driver));

    expect(oldDriver.status).to.equal(404);

    const newDriver = await api
      .get("/api/deliveries/" + delivery._id)
      .set("Cookie", cookie(users.secondDriver));

    expect(newDriver.status).to.equal(200);

    expect(newDriver.body.payload.driver).to.equal(
      String(users.secondDriver._id)
    );
  });

  // GRUPO 2: AUTENTICACION Y AUTORIZACION

  it("08 - Requiere autenticacion", async () => {
    await reject(
      { estimatedDeliveryAt: estimate() },
      401,
      "UNAUTHORIZED",
      null
    );
  });

  it("09 - Rechaza token invalido", async () => {
    await reject(
      { estimatedDeliveryAt: estimate() },
      401,
      "UNAUTHORIZED",
      "currentUser=invalid"
    );
  });

  it("10 - Rechaza token vencido", async () => {
    const token = jwt.sign(
      {
        id: String(users.admin._id),
        email: users.admin.email,
        role: ROLES.ADMIN
      },
      process.env.JWT_SECRET,
      { expiresIn: -60 }
    );

    await reject(
      { estimatedDeliveryAt: estimate() },
      401,
      "UNAUTHORIZED",
      "currentUser=" + token
    );
  });

  for (const [number, name] of [
    ["11", "customer"],
    ["12", "driver"],
    ["13", "organizer"]
  ]) {
    it(`${number} - Rechaza rol ${name}`, async () => {
      await reject(
        { estimatedDeliveryAt: estimate() },
        403,
        "FORBIDDEN",
        cookie(users[name])
      );
    });
  }

  it("14 - Rechaza administrador revocado", async () => {
    const token = cookie(users.revokedAdmin);

    await User.updateOne(
      { _id: users.revokedAdmin._id },
      { $set: { role: ROLES.USER } }
    );

    try {
      await reject(
        { estimatedDeliveryAt: estimate() },
        403,
        "FORBIDDEN",
        token
      );
    } finally {
      await User.updateOne(
        { _id: users.revokedAdmin._id },
        { $set: { role: ROLES.ADMIN } }
      );
    }
  });

  it("15 - Rechaza administrador eliminado", async () => {
    const removed = await createUser(
      "removedAdmin",
      ROLES.ADMIN
    );

    const token = cookie(removed);

    await User.deleteOne({
      _id: removed._id
    });

    await reject(
      { estimatedDeliveryAt: estimate() },
      401,
      "UNAUTHORIZED",
      token
    );
  });

  // GRUPO 3: VALIDACIONES

  it("16 - Rechaza ID de envio invalido", async () => {
    await reject(
      { estimatedDeliveryAt: estimate() },
      400,
      "VALIDATION_ERROR",
      adminCookie,
      "invalid"
    );
  });

  it("17 - Rechaza envio inexistente", async () => {
    await reject(
      { estimatedDeliveryAt: estimate() },
      404,
      "RESOURCE_NOT_FOUND",
      adminCookie,
      oid()
    );
  });

  it("18 - Rechaza cuerpo vacio", async () => {
    await reject(
      {},
      400,
      "VALIDATION_ERROR"
    );
  });

  it("19 - Rechaza repartidor invalido", async () => {
    await reject(
      { driver: "invalid" },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("20 - Rechaza repartidor inexistente", async () => {
    await reject(
      { driver: oid() },
      404,
      "USER_NOT_FOUND"
    );
  });

  it("21 - Rechaza usuario que no es DRIVER", async () => {
    for (const name of [
      "customer",
      "admin",
      "organizer"
    ]) {
      await reject(
        { driver: String(users[name]._id) },
        400,
        "VALIDATION_ERROR"
      );
    }
  });

  it("22 - Rechaza fecha invalida", async () => {
    await reject(
      {
        estimatedDeliveryAt:
          "2026-02-30T12:00:00Z"
      },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("23 - Rechaza fecha anterior a creacion", async () => {
    const date = new Date(
      delivery.createdAt.getTime() - 1000
    ).toISOString();

    await reject(
      { estimatedDeliveryAt: date },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("24 - Rechaza campos protegidos", async () => {
    for (const field of [
      "_id",
      "order",
      "status",
      "trackingCode",
      "trackingHistory",
      "proofs",
      "createdAt",
      "updatedAt",
      "shippedAt",
      "deliveredAt",
      "cancelledAt",
      "__v",
      "unknown"
    ]) {
      await reject(
        {
          driver: String(users.secondDriver._id),
          [field]: "invalid"
        },
        400,
        "VALIDATION_ERROR"
      );
    }
  });

  it("25 - Rechaza operadores y campos anidados", async () => {
    for (const body of [
      { driver: { $ne: null } },
      { driver: null },
      { $set: { status: S.DELIVERED } },
      { "driver.role": ROLES.ADMIN },
      { estimatedDeliveryAt: { $gt: 0 } }
    ]) {
      await reject(
        body,
        400,
        "VALIDATION_ERROR"
      );
    }
  });

  // GRUPO 4: OCHO ESTADOS LOGISTICOS

  const allowedReassignment = [
    S.PENDING,
    S.CONFIRMED,
    S.PREPARING,
    S.FAILED
  ];

  for (const status of Object.values(S)) {
    it(`Reasignacion - ${status}`, async () => {
      await setState(status);

      const body = {
        driver: String(users.secondDriver._id)
      };

      if (allowedReassignment.includes(status)) {
        const res = await patch(body);

        expect(res.status).to.equal(200);

        const stored = await persisted();

        expect(String(stored.driver)).to.equal(
          body.driver
        );

        expect(stored.status).to.equal(status);
      } else {
        await reject(
          body,
          409,
          "RESOURCE_CONFLICT"
        );
      }
    });
  }

  for (const status of Object.values(S)) {
    it(`Fecha estimada - ${status}`, async () => {
      await setState(status);

      const date = estimate();

      if ([S.DELIVERED, S.CANCELLED].includes(status)) {
        await reject(
          { estimatedDeliveryAt: date },
          409,
          "RESOURCE_CONFLICT"
        );
      } else {
        const res = await patch({
          estimatedDeliveryAt: date
        });

        expect(res.status).to.equal(200);

        const stored = await persisted();

        expect(
          stored.estimatedDeliveryAt.toISOString()
        ).to.equal(date);

        expect(stored.status).to.equal(status);
      }
    });
  }

  // GRUPO 5: CONCURRENCIA REAL

  it("42 - Dos solicitudes con la misma version", async () => {
    const original = repository.getById;

    let reads = 0;
    let release;
    let timer;

    const gate = new Promise(resolve => {
      release = resolve;
    });

    const timeout = new Promise((resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error("Timeout de concurrencia")),
        5000
      );
    });

    // Evitar rechazo no manejado si ninguna
    // solicitud llega a la barrera.
    timeout.catch(() => {});

    repository.getById = async function (id) {
      const doc = await original.call(this, id);

      if (String(id) === String(delivery._id)) {
        reads++;

        if (reads === 2) {
          release();
        }

        await Promise.race([gate, timeout]);
      }

      return doc;
    };

    const dates = [
      new Date(Date.now() + 86400000).toISOString(),
      new Date(Date.now() + 172800000).toISOString()
    ];

    try {
      const responses = await Promise.all([
        patch({ estimatedDeliveryAt: dates[0] }),
        patch({ estimatedDeliveryAt: dates[1] })
      ]);

      expect(reads).to.equal(2);

      expect(
        responses.map(res => res.status).sort()
      ).to.deep.equal([200, 409]);

      const winner = responses.find(
        res => res.status === 200
      );

      const loser = responses.find(
        res => res.status === 409
      );

      expect(loser.body.code).to.equal(
        "RESOURCE_CONFLICT"
      );

      const stored = await persisted();

      expect(stored.__v).to.equal(
        delivery.__v + 1
      );

      expect(
        stored.estimatedDeliveryAt.toISOString()
      ).to.equal(
        winner.body.payload.estimatedDeliveryAt
      );

      assert.deepEqual(
        stored.trackingHistory,
        delivery.trackingHistory
      );
    } finally {
      clearTimeout(timer);
      release();
      repository.getById = original;
    }
  });

  it("43 - Actualizaciones sucesivas incrementan version", async () => {
    const first = await patch({
      driver: String(users.secondDriver._id)
    });

    expect(first.status).to.equal(200);

    const second = await patch({
      estimatedDeliveryAt: estimate()
    });

    expect(second.status).to.equal(200);

    const stored = await persisted();

    expect(stored.__v).to.equal(
      delivery.__v + 2
    );

    expect(String(stored.driver)).to.equal(
      String(users.secondDriver._id)
    );
  });

  it("44 - Detecta cambio de estado antes de escritura", async () => {
    const original = repository.updateDetails;

    repository.updateDetails = async function (...args) {
      assertTestDatabase();

      await Delivery.updateOne(
        { _id: delivery._id },
        {
          $set: { status: S.CONFIRMED },
          $inc: { __v: 1 }
        }
      );

      return original.apply(this, args);
    };

    try {
      const res = await patch({
        driver: String(users.secondDriver._id)
      });

      expect(res.status).to.equal(409);

      expect(res.body.code).to.equal(
        "RESOURCE_CONFLICT"
      );

      const stored = await persisted();

      expect(stored.status).to.equal(S.CONFIRMED);

      expect(String(stored.driver)).to.equal(
        String(users.driver._id)
      );

      expect(stored.__v).to.equal(
        delivery.__v + 1
      );
    } finally {
      repository.updateDetails = original;
    }
  });

  it("45 - Oculta errores inesperados de persistencia", async () => {
    const original = repository.updateDetails;

    repository.updateDetails = async () => {
      throw new Error("PRIVATE_UPDATE_MARKER");
    };

    try {
      const res = await reject(
        { estimatedDeliveryAt: estimate() },
        500,
        "INTERNAL_ERROR"
      );

      expect(
        JSON.stringify(res.body)
      ).not.to.include("PRIVATE_UPDATE_MARKER");
    } finally {
      repository.updateDetails = original;
    }
  });
});
