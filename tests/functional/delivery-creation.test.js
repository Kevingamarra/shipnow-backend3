import deliveriesRepository from "../../src/repositories/deliveries.repository.js";
import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";

import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

import {
  ROLES,
  ORDER_STATUS,
  DELIVERY_STATUS
} from "../../src/constants/index.js";

import {
  validateTrackingHistory
} from "../../src/utils/trackingValidation.js";

const api = request(app);
const endpoint = "/api/deliveries";

const oid = () =>
  new mongoose.Types.ObjectId().toString();

describe("Envios - creacion funcional", function () {
  const userIds = [];
  const orderIds = [];
  const deliveryIds = [];

  let admin;
  let customer;
  let driver;
  let organizer;
  let revokedAdmin;

  let pendingOrder;
  let confirmedOrder;
  let cancelledOrder;
  let deliveredOrder;

  let adminCookie;

  const cookie = user =>
    "currentUser=" + generateToken(user);

  const validInput = () => ({
    order: String(pendingOrder._id),
    driver: String(driver._id)
  });

  async function createUser(name, role) {
    assertTestDatabase();

    const user = await User.create({
      first_name: name,
      last_name: "DeliveryTesting",
      email: `${name.toLowerCase()}-${oid()}@example.com`,
      password: "testing-only-not-for-login",
      role
    });

    userIds.push(user._id);

    return user;
  }

  async function createOrder(status) {
    assertTestDatabase();

    const order = await Order.create({
      user: customer._id,
      products: [],
      total: 1500,
      status
    });

    orderIds.push(order._id);

    return order;
  }

  async function post(body, authCookie = adminCookie) {
    assertTestDatabase();

    let operation = api.post(endpoint);

    if (authCookie !== null) {
      operation = operation.set("Cookie", authCookie);
    }

    const response = await operation.send(body);

    const id = response.body?.payload?._id;

    if (response.status === 201 && id) {
      deliveryIds.push(id);
    }

    return response;
  }

  async function createSuccess(overrides = {}) {
    const response = await post({
      ...validInput(),
      ...overrides
    });

    expect(response.status).to.equal(201);
    expect(response.body.status).to.equal("success");

    return response.body.payload;
  }

  async function reject(
    body,
    status,
    code,
    authCookie = adminCookie
  ) {
    assertTestDatabase();

    const before = await Delivery.countDocuments({});

    const response = await post(body, authCookie);

    const after = await Delivery.countDocuments({});

    expect(response.status).to.equal(status);
    expect(response.body.status).to.equal("error");
    expect(response.body.code).to.equal(code);
    expect(response.body.message).to.be.a("string");
    expect(after).to.equal(before);

    return response;
  }

  before(async function () {
    assertTestDatabase();

    admin = await createUser("Admin", ROLES.ADMIN);
    customer = await createUser("Customer", ROLES.USER);
    driver = await createUser("Driver", ROLES.DRIVER);
    organizer = await createUser("Organizer", ROLES.ORGANIZER);

    revokedAdmin = await createUser(
      "RevokedAdmin",
      ROLES.ADMIN
    );

    adminCookie = cookie(admin);

    pendingOrder = await createOrder(
      ORDER_STATUS.PENDING
    );

    confirmedOrder = await createOrder(
      ORDER_STATUS.CONFIRMED
    );

    cancelledOrder = await createOrder(
      ORDER_STATUS.CANCELLED
    );

    deliveredOrder = await createOrder(
      ORDER_STATUS.DELIVERED
    );
  });

  after(async function () {
    assertTestDatabase();

    await Delivery.deleteMany({
      $or: [
        { _id: { $in: deliveryIds } },
        { order: { $in: orderIds } }
      ]
    });

    await Order.deleteMany({
      _id: { $in: orderIds }
    });

    await User.deleteMany({
      _id: { $in: userIds }
    });
  });

  // GRUPO 1: CREACION Y TRACKING (10)

  it("01 - Crea un envio con HTTP 201", async function () {
    const payload = await createSuccess();

    expect(payload._id).to.be.a("string");
    expect(payload.status).to.equal(
      DELIVERY_STATUS.PENDING
    );
  });

  it("02 - Persiste el envio en MongoDB", async function () {
    const payload = await createSuccess();

    const stored = await Delivery.findById(
      payload._id
    ).lean();

    expect(stored).to.not.equal(null);
    expect(String(stored.order)).to.equal(
      String(pendingOrder._id)
    );

    expect(String(stored.driver)).to.equal(
      String(driver._id)
    );

    expect(stored.status).to.equal(
      DELIVERY_STATUS.PENDING
    );
  });

  it("03 - Genera tracking con formato correcto", async function () {
    const payload = await createSuccess();

    expect(payload.trackingCode).to.match(
      /^SN-[A-F0-9]{16}$/
    );

    const stored = await Delivery.findById(
      payload._id
    ).lean();

    expect(stored.trackingCode).to.equal(
      payload.trackingCode
    );
  });

  it("04 - Genera codigos distintos", async function () {
    const first = await createSuccess();
    const second = await createSuccess();

    expect(first.trackingCode).to.not.equal(
      second.trackingCode
    );

    expect(first._id).to.not.equal(second._id);
  });

  it("05 - Registra historial inicial PENDING", async function () {
    const payload = await createSuccess();

    expect(payload.trackingHistory).to.have.lengthOf(1);

    const event = payload.trackingHistory[0];

    expect(event.status).to.equal(
      DELIVERY_STATUS.PENDING
    );

    expect(event.previousStatus).to.equal(null);
  });

  it("06 - Registra administrador autenticado", async function () {
    const payload = await createSuccess();

    expect(
      payload.trackingHistory[0].changedBy
    ).to.equal(String(admin._id));
  });

  it("07 - Historial persistido y cronologia valida", async function () {
    const payload = await createSuccess();

    const stored = await Delivery.findById(
      payload._id
    ).lean();

    expect(
      stored.trackingHistory[0].occurredAt.getTime()
    ).to.equal(stored.createdAt.getTime());

    expect(
      validateTrackingHistory(
        stored.trackingHistory,
        stored.status,
        stored.createdAt
      )
    ).to.equal(true);
  });

  it("08 - Acepta fecha estimada valida", async function () {
    const estimate = new Date(
      Date.now() + 86400000
    ).toISOString();

    const payload = await createSuccess({
      estimatedDeliveryAt: estimate
    });

    expect(payload.estimatedDeliveryAt).to.equal(
      estimate
    );

    const stored = await Delivery.findById(
      payload._id
    ).lean();

    expect(
      stored.estimatedDeliveryAt.toISOString()
    ).to.equal(estimate);
  });

  it("09 - Inicializa fechas y archivos opcionales", async function () {
    const payload = await createSuccess();

    expect(payload.estimatedDeliveryAt).to.equal(null);
    expect(payload.shippedAt).to.equal(null);
    expect(payload.deliveredAt).to.equal(null);
    expect(payload.cancelledAt).to.equal(null);
    expect(payload.proofs).to.deep.equal([]);
  });

  it("10 - Excluye version interna de la respuesta", async function () {
    const payload = await createSuccess();

    expect(payload).to.not.have.property("__v");
    expect(payload).to.not.have.property("password");

    const stored = await Delivery.findById(
      payload._id
    ).lean();

    expect(stored.__v).to.equal(0);
  });

  // GRUPO 2: AUTENTICACION Y AUTORIZACION (7)

  it("11 - Rechaza solicitud sin autenticacion", async function () {
    await reject(
      validInput(),
      401,
      "UNAUTHORIZED",
      null
    );
  });

  it("12 - Rechaza token invalido", async function () {
    await reject(
      validInput(),
      401,
      "UNAUTHORIZED",
      "currentUser=token-invalido"
    );
  });

  it("13 - Rechaza token vencido", async function () {
    const token = jwt.sign(
      {
        id: String(admin._id),
        email: admin.email,
        role: ROLES.ADMIN
      },
      process.env.JWT_SECRET,
      { expiresIn: -60 }
    );

    await reject(
      validInput(),
      401,
      "UNAUTHORIZED",
      "currentUser=" + token
    );
  });

  it("14 - Rechaza rol USER", async function () {
    await reject(
      validInput(),
      403,
      "FORBIDDEN",
      cookie(customer)
    );
  });

  it("15 - Rechaza rol DRIVER", async function () {
    await reject(
      validInput(),
      403,
      "FORBIDDEN",
      cookie(driver)
    );
  });

  it("16 - Rechaza rol ORGANIZER", async function () {
    await reject(
      validInput(),
      403,
      "FORBIDDEN",
      cookie(organizer)
    );
  });

  it("17 - Rechaza administrador con permisos revocados", async function () {
    const previousCookie = cookie(revokedAdmin);

    await User.updateOne(
      { _id: revokedAdmin._id },
      { $set: { role: ROLES.USER } }
    );

    try {
      await reject(
        validInput(),
        403,
        "FORBIDDEN",
        previousCookie
      );
    } finally {
      await User.updateOne(
        { _id: revokedAdmin._id },
        { $set: { role: ROLES.ADMIN } }
      );
    }
  });

  // GRUPO 3: VALIDACION Y SEGURIDAD (10)

  it("18 - Rechaza cuerpo vacio", async function () {
    await reject({}, 400, "VALIDATION_ERROR");
  });

  it("19 - Rechaza pedido ausente", async function () {
    await reject(
      { driver: String(driver._id) },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("20 - Rechaza repartidor ausente", async function () {
    await reject(
      { order: String(pendingOrder._id) },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("21 - Rechaza ID de pedido invalido", async function () {
    await reject(
      { ...validInput(), order: "invalid" },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("22 - Rechaza ID de repartidor invalido", async function () {
    await reject(
      { ...validInput(), driver: "invalid" },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("23 - Rechaza fecha estimada invalida", async function () {
    await reject(
      {
        ...validInput(),
        estimatedDeliveryAt: "invalid"
      },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("24 - Rechaza fecha estimada anterior", async function () {
    await reject(
      {
        ...validInput(),
        estimatedDeliveryAt: "2020-01-01T00:00:00Z"
      },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("25 - Rechaza estado y tracking impuestos", async function () {
    for (const changes of [
      { status: DELIVERY_STATUS.DELIVERED },
      { trackingCode: "SN-0123456789ABCDEF" }
    ]) {
      await reject(
        { ...validInput(), ...changes },
        400,
        "VALIDATION_ERROR"
      );
    }
  });

  it("26 - Rechaza falsificacion de historial y responsable", async function () {
    for (const changes of [
      { changedBy: String(customer._id) },
      { trackingHistory: [] },
      { createdAt: "2020-01-01T00:00:00Z" },
      { deliveredAt: new Date().toISOString() },
      { shippedAt: new Date().toISOString() },
      { cancelledAt: new Date().toISOString() },
      { proofs: [] },
      { updatedAt: new Date().toISOString() },
      { _id: oid() },
      { __v: 10 }
    ]) {
      await reject(
        { ...validInput(), ...changes },
        400,
        "VALIDATION_ERROR"
      );
    }
  });

  it("27 - Rechaza operadores y campos desconocidos", async function () {
    for (const changes of [
      { $set: { status: "DELIVERED" } },
      { "trackingHistory.0.status": "DELIVERED" },
      { unknownField: true },
      { order: { $ne: null } },
      { driver: { $gt: "" } }
    ]) {
      await reject(
        { ...validInput(), ...changes },
        400,
        "VALIDATION_ERROR"
      );
    }
  });

  // GRUPO 4: REFERENCIAS Y NEGOCIO (8)

  it("28 - Rechaza pedido inexistente", async function () {
    await reject(
      { ...validInput(), order: oid() },
      404,
      "ORDER_NOT_FOUND"
    );
  });

  it("29 - Rechaza repartidor inexistente", async function () {
    await reject(
      { ...validInput(), driver: oid() },
      404,
      "USER_NOT_FOUND"
    );
  });

  it("30 - Rechaza usuario comun como repartidor", async function () {
    await reject(
      {
        ...validInput(),
        driver: String(customer._id)
      },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("31 - Rechaza administrador como repartidor", async function () {
    await reject(
      {
        ...validInput(),
        driver: String(admin._id)
      },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("32 - Rechaza organizador como repartidor", async function () {
    await reject(
      {
        ...validInput(),
        driver: String(organizer._id)
      },
      400,
      "VALIDATION_ERROR"
    );
  });

  it("33 - Rechaza pedido cancelado", async function () {
    await reject(
      {
        ...validInput(),
        order: String(cancelledOrder._id)
      },
      409,
      "RESOURCE_CONFLICT"
    );
  });

  it("34 - Rechaza pedido entregado", async function () {
    await reject(
      {
        ...validInput(),
        order: String(deliveredOrder._id)
      },
      409,
      "RESOURCE_CONFLICT"
    );
  });

  it("35 - Permite pedido confirmado y conserva referencias", async function () {
    const payload = await createSuccess({
      order: String(confirmedOrder._id)
    });

    const stored = await Delivery.findById(
      payload._id
    )
      .populate("order")
      .populate("driver", "-password")
      .lean();

    expect(String(stored.order._id)).to.equal(
      String(confirmedOrder._id)
    );

    expect(stored.order.status).to.equal(
      ORDER_STATUS.CONFIRMED
    );

    expect(stored.driver.role).to.equal(
      ROLES.DRIVER
    );

    expect(stored.driver).to.not.have.property(
      "password"
    );

    expect(stored.status).to.equal(
      DELIVERY_STATUS.PENDING
    );
  });

  // GRUPO 5: CONCURRENCIA Y RESILIENCIA (5)

  it("36 - Creacion concurrente con tracking unico", async function () {
    assertTestDatabase();

    const results = await Promise.all(
      Array.from(
        { length: 5 },
        () => post(validInput())
      )
    );

    for (const response of results) {
      expect(response.status).to.equal(201);
      expect(response.body.status).to.equal("success");
    }

    const payloads = results.map(
      response => response.body.payload
    );

    const ids = payloads.map(item => item._id);

    const codes = payloads.map(
      item => item.trackingCode
    );

    expect(new Set(ids).size).to.equal(5);
    expect(new Set(codes).size).to.equal(5);

    const stored = await Delivery.find({
      _id: { $in: ids }
    }).lean();

    expect(stored).to.have.lengthOf(5);

    for (const doc of stored) {
      expect(doc.status).to.equal(
        DELIVERY_STATUS.PENDING
      );

      expect(doc.trackingHistory).to.have.lengthOf(1);

      expect(
        validateTrackingHistory(
          doc.trackingHistory,
          doc.status,
          doc.createdAt
        )
      ).to.equal(true);
    }
  });

  it("37 - Rechaza administrador eliminado", async function () {
    assertTestDatabase();

    const removedAdmin = await createUser(
      "RemovedAdmin",
      ROLES.ADMIN
    );

    const previousCookie = cookie(removedAdmin);

    await User.deleteOne({
      _id: removedAdmin._id
    });

    await reject(
      validInput(), 401,
      "UNAUTHORIZED",
      previousCookie
    );
  });

  it("38 - Recuperacion ante colision real de tracking", async function () {
    assertTestDatabase();

    const existing = await createSuccess();

    const originalCreate =
      deliveriesRepository.create;

    let attempts = 0;
    let collisions = 0;

    deliveriesRepository.create = async function (data) {
      attempts++;

      if (attempts === 1) {
        try {
          return await originalCreate.call(this, {
            ...data,
            trackingCode: existing.trackingCode
          });
        } catch (error) {
          expect(error.code).to.equal(11000);
          collisions++;
          throw error;
        }
      }

      return originalCreate.call(this, data);
    };

    try {
      const before = await Delivery.countDocuments({});

      const created = await createSuccess();

      expect(attempts).to.equal(2);
      expect(collisions).to.equal(1);

      expect(created.trackingCode).to.not.equal(
        existing.trackingCode
      );

      expect(
        await Delivery.countDocuments({})
      ).to.equal(before + 1);

      expect(
        await Delivery.findById(created._id)
      ).to.not.equal(null);

    } finally {
      deliveriesRepository.create = originalCreate;
    }
  });

  it("39 - Limita a tres los intentos por colision", async function () {
    assertTestDatabase();

    const existing = await createSuccess();

    const originalCreate =
      deliveriesRepository.create;

    let attempts = 0;

    deliveriesRepository.create = async function (data) {
      attempts++;

      return originalCreate.call(this, {
        ...data,
        trackingCode: existing.trackingCode
      });
    };

    try {
      await reject(
        validInput(),
        409,
        "RESOURCE_CONFLICT"
      );

      expect(attempts).to.equal(3);

      const stored = await Delivery.findById(
        existing._id
      ).lean();

      expect(stored.trackingCode).to.equal(
        existing.trackingCode
      );

    } finally {
      deliveriesRepository.create = originalCreate;
    }
  });

  it("40 - Error interno sin exposicion de datos sensibles", async function () {
    assertTestDatabase();

    const originalCreate =
      deliveriesRepository.create;

    const marker =
      "INTERNAL_PRIVATE_TEST_MARKER_12834";

    let attempts = 0;

    deliveriesRepository.create = async function () {
      attempts++;
      throw new Error(marker);
    };

    try {
      const response = await reject(
        validInput(),
        500,
        "INTERNAL_ERROR"
      );

      expect(attempts).to.equal(1);

      expect(
        JSON.stringify(response.body)
      ).to.not.include(marker);

      expect(response.body).to.not.have.property(
        "stack"
      );

    } finally {
      deliveriesRepository.create = originalCreate;
    }
  });
});
