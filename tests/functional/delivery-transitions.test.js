import { describe, it, before, after, beforeEach } from "mocha";
import { expect } from "chai";
import assert from "node:assert/strict";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import { ROLES, ORDER_STATUS, DELIVERY_STATUS as S } from "../../src/constants/index.js";
import repository from "../../src/repositories/deliveries.repository.js";
import { createTrackingEvent, validateTrackingHistory } from "../../src/utils/trackingValidation.js";
import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";
import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

describe("Delivery - Transiciones logisticas", function () {
  const api = request(app);
  const endpoint = "/api/deliveries";

  const userIds = [];
  let order;
  let delivery;

  let admin;
  let customer;
  let driver;
  let otherDriver;
  let organizer;
  let revoked;
  let removed;

  const cookie = user =>
    "currentUser=" + generateToken(user);

  const oid = () =>
    new mongoose.Types.ObjectId();

  async function createUser(role) {
    const _id = oid();

    userIds.push(_id);

    return User.create({
      _id,
      first_name: "Tracking",
      last_name: "Testing",
      email: `tracking-${_id}@example.test`,
      password: "isolated-testing-password",
      role
    });
  }

  before(async () => {
    assertTestDatabase();

    admin = await createUser(ROLES.ADMIN);
    customer = await createUser(ROLES.USER);
    driver = await createUser(ROLES.DRIVER);
    otherDriver = await createUser(ROLES.DRIVER);
    organizer = await createUser(ROLES.ORGANIZER);
    revoked = await createUser(ROLES.ADMIN);
    removed = await createUser(ROLES.ADMIN);

    order = await Order.create({
      user: customer._id,
      products: [],
      total: 1000,
      status: ORDER_STATUS.PENDING
    });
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

    await User.deleteMany({
      _id: { $in: userIds }
    });
  });

  beforeEach(async () => {
    assertTestDatabase();

    const response = await api.post(endpoint)
      .set("Cookie", cookie(admin))
      .send({
        order: String(order._id),
        driver: String(driver._id)
      })
      .expect(201);

    delivery = response.body.payload;
  });

  function patch(
    body,
    authCookie = cookie(admin),
    id = delivery._id
  ) {
    assertTestDatabase();

    const req = api.patch(
      `${endpoint}/${id}/status`
    );

    if (authCookie !== null) {
      req.set("Cookie", authCookie);
    }

    return req.send(body);
  }

  async function persisted() {
    assertTestDatabase();

    return Delivery.findById(
      delivery._id
    ).lean();
  }

  async function move(
    status,
    actor = admin,
    details = {}
  ) {
    const response = await patch(
      { status, ...details },
      cookie(actor)
    ).expect(200);

    expect(response.body.status)
      .to.equal("success");

    expect(response.body.payload.status)
      .to.equal(status);

    return response.body.payload;
  }

  async function reach(status) {
    const paths = {
      PENDING: [],
      CONFIRMED: [S.CONFIRMED],
      PREPARING: [
        S.CONFIRMED,
        S.PREPARING
      ],
      IN_TRANSIT: [
        S.CONFIRMED,
        S.PREPARING,
        S.IN_TRANSIT
      ],
      OUT_FOR_DELIVERY: [
        S.CONFIRMED,
        S.PREPARING,
        S.IN_TRANSIT,
        S.OUT_FOR_DELIVERY
      ],
      FAILED: [
        S.CONFIRMED,
        S.PREPARING,
        S.IN_TRANSIT,
        S.OUT_FOR_DELIVERY,
        S.FAILED
      ],
      DELIVERED: [
        S.CONFIRMED,
        S.PREPARING,
        S.IN_TRANSIT,
        S.OUT_FOR_DELIVERY,
        S.DELIVERED
      ],
      CANCELLED: [S.CANCELLED]
    };

    assert(paths[status]);

    for (const next of paths[status]) {
      await move(next);
    }
  }

  async function reject(
    body,
    status,
    code,
    authCookie = cookie(admin),
    id = delivery._id
  ) {
    const before = await persisted();

    const response = await patch(
      body,
      authCookie,
      id
    ).expect(status);

    expect(response.body.status)
      .to.equal("error");

    expect(response.body.code)
      .to.equal(code);

    expect(response.body)
      .not.to.have.property("payload");

    assert.deepEqual(
      await persisted(),
      before
    );

    return response;
  }

  // GRUPO 1: CICLO LOGISTICO (10)

  it("01 - Confirma un envio pendiente", async () => {
    await move(S.CONFIRMED);
  });

  it("02 - Prepara un envio confirmado", async () => {
    await reach(S.CONFIRMED);
    await move(S.PREPARING);
  });

  it("03 - DRIVER inicia traslado", async () => {
    await reach(S.PREPARING);
    await move(S.IN_TRANSIT, driver);
  });

  it("04 - DRIVER inicia reparto", async () => {
    await reach(S.IN_TRANSIT);
    await move(S.OUT_FOR_DELIVERY, driver);
  });

  it("05 - DRIVER completa entrega", async () => {
    await reach(S.OUT_FOR_DELIVERY);
    await move(S.DELIVERED, driver);
  });

  it("06 - DRIVER registra entrega fallida", async () => {
    await reach(S.OUT_FOR_DELIVERY);
    await move(S.FAILED, driver);
  });

  it("07 - DRIVER reintenta entrega", async () => {
    await reach(S.FAILED);
    await move(S.IN_TRANSIT, driver);
  });

  for (const [number, status] of [
    ["08", S.PENDING],
    ["09", S.PREPARING],
    ["10", S.FAILED]
  ]) {
    it(`${number} - ADMIN cancela desde ${status}`, async () => {
      await reach(status);
      await move(S.CANCELLED);
    });
  }

  // GRUPO 2: PERSISTENCIA (8)

  it("11 - Persiste estado y version", async () => {
    const before = await persisted();

    await move(S.CONFIRMED);

    const stored = await persisted();

    assert.equal(stored.status, S.CONFIRMED);
    assert.equal(stored.__v, before.__v + 1);
    assert.equal(stored.trackingHistory.length, 2);
  });

  it("12 - Conserva eventos anteriores", async () => {
    const before = await persisted();

    await move(S.CONFIRMED);

    const stored = await persisted();

    assert.deepEqual(
      stored.trackingHistory.slice(0, 1),
      before.trackingHistory
    );
  });

  it("13 - Persiste identidad y detalles", async () => {
    await reach(S.PREPARING);

    await move(S.IN_TRANSIT, driver, {
      notes: "  Paquete retirado  ",
      location: "  Buenos Aires  "
    });

    const stored = await persisted();
    const event = stored.trackingHistory.at(-1);

    assert.equal(
      String(event.changedBy),
      String(driver._id)
    );

    assert.equal(event.previousStatus, S.PREPARING);
    assert.equal(event.status, S.IN_TRANSIT);
    assert.equal(event.notes, "Paquete retirado");
    assert.equal(event.location, "Buenos Aires");
  });

  it("14 - Genera fecha de evento en servidor", async () => {
    const before = Date.now();

    await move(S.CONFIRMED);

    const stored = await persisted();
    const event = stored.trackingHistory.at(-1);

    assert(event.occurredAt.getTime() >= before);
    assert(event.occurredAt.getTime() <= Date.now());
  });

  it("15 - Conserva primera fecha de despacho", async () => {
    await reach(S.FAILED);

    const before = await persisted();

    assert(before.shippedAt instanceof Date);

    await move(S.IN_TRANSIT, driver);

    const stored = await persisted();

    assert.deepEqual(
      stored.shippedAt,
      before.shippedAt
    );
  });

  it("16 - Persiste fecha de entrega", async () => {
    await reach(S.OUT_FOR_DELIVERY);
    await move(S.DELIVERED, driver);

    const stored = await persisted();

    assert.deepEqual(
      stored.deliveredAt,
      stored.trackingHistory.at(-1).occurredAt
    );

    assert.equal(stored.cancelledAt, null);
  });

  it("17 - Persiste fecha de cancelacion", async () => {
    await move(S.CANCELLED);

    const stored = await persisted();

    assert.deepEqual(
      stored.cancelledAt,
      stored.trackingHistory.at(-1).occurredAt
    );

    assert.equal(stored.deliveredAt, null);
  });

  it("18 - Historial integro y respuesta segura", async () => {
    const before = await persisted();

    await reach(S.OUT_FOR_DELIVERY);

    const result = await move(
      S.DELIVERED,
      driver
    );

    const stored = await persisted();

    assert.equal(
      validateTrackingHistory(
        stored.trackingHistory,
        stored.status,
        stored.createdAt
      ),
      true
    );

    assert.equal(
      stored.trackingCode,
      before.trackingCode
    );

    assert.deepEqual(stored.order, before.order);
    assert.deepEqual(stored.driver, before.driver);
    assert.deepEqual(stored.proofs, before.proofs);

    assert.deepEqual(
      Object.keys(result).sort(),
      [
        "_id", "order", "driver", "status",
        "trackingCode", "estimatedDeliveryAt",
        "shippedAt", "deliveredAt", "cancelledAt",
        "createdAt", "updatedAt"
      ].sort()
    );
  });

  // GRUPO 3: AUTENTICACION Y PERMISOS (12)

  it("19 - Sin autenticacion", async () => {
    await reject(
      { status: S.CONFIRMED },
      401, "UNAUTHORIZED", null
    );
  });

  it("20 - Token invalido", async () => {
    await reject(
      { status: S.CONFIRMED },
      401, "UNAUTHORIZED",
      "currentUser=invalid"
    );
  });

  it("21 - Token expirado", async () => {
    const token = jwt.sign({
      id: String(admin._id),
      email: admin.email,
      role: admin.role
    }, process.env.JWT_SECRET, {
      expiresIn: -60
    });

    await reject(
      { status: S.CONFIRMED },
      401, "UNAUTHORIZED",
      "currentUser=" + token
    );
  });

  it("22 - USER prohibido", async () => {
    await reject(
      { status: S.CONFIRMED },
      403, "FORBIDDEN",
      cookie(customer)
    );
  });

  it("23 - ORGANIZER prohibido", async () => {
    await reject(
      { status: S.CONFIRMED },
      403, "FORBIDDEN",
      cookie(organizer)
    );
  });

  it("24 - ADMIN revocado", async () => {
    const authCookie = cookie(revoked);

    await User.updateOne(
      { _id: revoked._id },
      { $set: { role: ROLES.USER } }
    );

    try {
      await reject(
        { status: S.CONFIRMED },
        403, "FORBIDDEN", authCookie
      );
    } finally {
      await User.updateOne(
        { _id: revoked._id },
        { $set: { role: ROLES.ADMIN } }
      );
    }
  });

  it("25 - Usuario eliminado", async () => {
    const authCookie = cookie(removed);

    await User.deleteOne({
      _id: removed._id
    });

    await reject(
      { status: S.CONFIRMED },
      401, "UNAUTHORIZED", authCookie
    );
  });

  it("26 - DRIVER ajeno", async () => {
    await reach(S.PREPARING);

    await reject(
      { status: S.IN_TRANSIT },
      404, "RESOURCE_NOT_FOUND",
      cookie(otherDriver)
    );
  });

  it("27 - DRIVER no confirma", async () => {
    await reject(
      { status: S.CONFIRMED },
      403, "FORBIDDEN",
      cookie(driver)
    );
  });

  it("28 - DRIVER no prepara", async () => {
    await reach(S.CONFIRMED);

    await reject(
      { status: S.PREPARING },
      403, "FORBIDDEN",
      cookie(driver)
    );
  });

  it("29 - DRIVER no cancela", async () => {
    await reject(
      { status: S.CANCELLED },
      403, "FORBIDDEN",
      cookie(driver)
    );
  });

  it("30 - DRIVER revocado", async () => {
    await reach(S.PREPARING);

    const authCookie = cookie(driver);

    await User.updateOne(
      { _id: driver._id },
      { $set: { role: ROLES.USER } }
    );

    try {
      await reject(
        { status: S.IN_TRANSIT },
        403, "FORBIDDEN", authCookie
      );
    } finally {
      await User.updateOne(
        { _id: driver._id },
        { $set: { role: ROLES.DRIVER } }
      );
    }
  });

  // GRUPO 4: VALIDACION (10)

  it("31 - ID invalido", async () => {
    await reject(
      { status: S.CONFIRMED },
      400, "VALIDATION_ERROR",
      cookie(admin), "invalid"
    );
  });

  it("32 - Envio inexistente", async () => {
    await reject(
      { status: S.CONFIRMED },
      404, "RESOURCE_NOT_FOUND",
      cookie(admin), String(oid())
    );
  });

  const invalidBodies = [
    ["33", "Cuerpo vacio", {}],
    ["34", "Estado desconocido", {
      status: "UNKNOWN"
    }],
    ["35", "Estado null", {
      status: null
    }],
    ["36", "Estado objeto", {
      status: { $ne: null }
    }],
    ["37", "Notas invalidas", {
      status: S.CONFIRMED,
      notes: 123
    }],
    ["38", "Notas demasiado largas", {
      status: S.CONFIRMED,
      notes: "a".repeat(501)
    }],
    ["39", "Ubicacion demasiado larga", {
      status: S.CONFIRMED,
      location: "a".repeat(201)
    }]
  ];

  for (const [number, name, body] of invalidBodies) {
    it(`${number} - ${name}`, async () => {
      await reject(
        body,
        400, "VALIDATION_ERROR"
      );
    });
  }

  it("40 - Campos internos protegidos", async () => {
    const fields = {
      changedBy: String(driver._id),
      occurredAt: new Date().toISOString(),
      previousStatus: S.PENDING,
      trackingHistory: [],
      trackingCode: "SN-ABCDEF1234567890",
      __v: 0,
      driver: String(otherDriver._id),
      order: String(order._id),
      createdAt: new Date().toISOString(),
      shippedAt: new Date().toISOString(),
      deliveredAt: new Date().toISOString(),
      cancelledAt: new Date().toISOString(),
      proofs: [],
      $set: { status: S.DELIVERED }
    };

    for (const [field, value] of Object.entries(fields)) {
      await reject({
        status: S.CONFIRMED,
        [field]: value
      }, 400, "VALIDATION_ERROR");
    }
  });

  // GRUPO 5: TRANSICIONES PROHIBIDAS (5)

  for (const [number, current, next] of [
    ["41", S.PENDING, S.DELIVERED],
    ["42", S.PENDING, S.PENDING],
    ["43", S.IN_TRANSIT, S.CANCELLED],
    ["44", S.DELIVERED, S.FAILED],
    ["45", S.CANCELLED, S.PENDING]
  ]) {
    it(`${number} - Rechaza ${current} a ${next}`, async () => {
      await reach(current);

      await reject(
        { status: next },
        409, "RESOURCE_CONFLICT"
      );
    });
  }

  // GRUPO 6: CAPACIDAD (3)

  async function setCapacity(length) {
    assertTestDatabase();

    const states = [
      S.PENDING,
      S.CONFIRMED,
      S.PREPARING,
      S.IN_TRANSIT,
      S.OUT_FOR_DELIVERY,
      S.FAILED
    ];

    while (states.length < length) {
      states.push(
        [S.IN_TRANSIT, S.OUT_FOR_DELIVERY, S.FAILED][
          (states.length - 6) % 3
        ]
      );
    }

    const stored = await persisted();

    const history = states.map((status, i) =>
      createTrackingEvent({
        previousStatus: i ? states[i - 1] : null,
        status,
        changedBy: String(admin._id),
        occurredAt: stored.createdAt
      })
    );

    await Delivery.updateOne(
      { _id: delivery._id },
      {
        $set: {
          status: states.at(-1),
          trackingHistory: history,
          shippedAt: stored.createdAt
        },
        $inc: { __v: 1 }
      }
    );
  }

  it("46 - Reintento sin capacidad rechazado", async () => {
    await setCapacity(99);

    await reject(
      { status: S.IN_TRANSIT },
      409, "RESOURCE_CONFLICT",
      cookie(driver)
    );
  });

  it("47 - Finaliza con 100 eventos", async () => {
    await setCapacity(99);

    const before = await persisted();

    await move(S.CANCELLED);

    const stored = await persisted();

    assert.equal(stored.trackingHistory.length, 100);
    assert.equal(stored.status, S.CANCELLED);

    assert.deepEqual(
      stored.trackingHistory.slice(0, 99),
      before.trackingHistory
    );
  });

  it("48 - Historial antiguo agotado protegido", async () => {
    await setCapacity(100);

    await reject(
      { status: S.OUT_FOR_DELIVERY },
      409, "RESOURCE_CONFLICT"
    );
  });

  // GRUPO 7: CONCURRENCIA Y ERRORES (4)

  it("49 - Dos transiciones concurrentes", async () => {
    await reach(S.OUT_FOR_DELIVERY);

    const before = await persisted();
    const original = repository.getById;

    let arrivals = 0;
    let release;

    const barrier = new Promise(resolve => {
      release = resolve;
    });

    const timeout = setTimeout(release, 5000);

    repository.getById = async function (...args) {
      const result = await original.apply(this, args);

      if (String(args[0]) === String(delivery._id)) {
        arrivals++;

        if (arrivals === 2) release();

        await barrier;
      }

      return result;
    };

    try {
      const results = await Promise.all([
        patch(
          { status: S.DELIVERED },
          cookie(driver)
        ),
        patch(
          { status: S.FAILED },
          cookie(driver)
        )
      ]);

      assert.equal(arrivals, 2);

      assert.deepEqual(
        results.map(r => r.status).sort(),
        [200, 409]
      );

      const stored = await persisted();

      assert.equal(stored.__v, before.__v + 1);

      assert.equal(
        stored.trackingHistory.length,
        before.trackingHistory.length + 1
      );

      assert.equal(
        validateTrackingHistory(
          stored.trackingHistory,
          stored.status,
          stored.createdAt
        ),
        true
      );
    } finally {
      clearTimeout(timeout);
      release();
      repository.getById = original;
    }
  });

  it("50 - Transiciones sucesivas incrementan version", async () => {
    const before = await persisted();

    await move(S.CONFIRMED);
    await move(S.PREPARING);
    await move(S.IN_TRANSIT, driver);

    const stored = await persisted();

    assert.equal(stored.__v, before.__v + 3);

    assert.equal(
      stored.trackingHistory.length,
      before.trackingHistory.length + 3
    );
  });

  it("51 - Reasignacion concurrente impide escritura", async () => {
    await reach(S.PREPARING);

    const before = await persisted();
    const original = repository.transitionStatus;

    repository.transitionStatus = async function (...args) {
      assertTestDatabase();

      await Delivery.updateOne(
        { _id: delivery._id },
        {
          $set: { driver: otherDriver._id },
          $inc: { __v: 1 }
        }
      );

      return original.apply(this, args);
    };

    try {
      const response = await patch(
        { status: S.IN_TRANSIT },
        cookie(driver)
      ).expect(409);

      expect(response.body.code)
        .to.equal("RESOURCE_CONFLICT");

      const stored = await persisted();

      assert.equal(
        String(stored.driver),
        String(otherDriver._id)
      );

      assert.equal(stored.status, S.PREPARING);
      assert.equal(stored.__v, before.__v + 1);

      assert.deepEqual(
        stored.trackingHistory,
        before.trackingHistory
      );
    } finally {
      repository.transitionStatus = original;
    }
  });

  it("52 - Error interno sin exposicion de detalles", async () => {
    const original = repository.transitionStatus;

    repository.transitionStatus = async () => {
      throw new Error(
        "PRIVATE_DELIVERY_TRANSITION_MARKER"
      );
    };

    try {
      const response = await reject(
        { status: S.CONFIRMED },
        500, "INTERNAL_ERROR"
      );

      assert(!JSON.stringify(response.body).includes(
        "PRIVATE_DELIVERY_TRANSITION_MARKER"
      ));
    } finally {
      repository.transitionStatus = original;
    }
  });
});
