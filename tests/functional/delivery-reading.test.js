import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";

import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";

import deliveriesRepository from
  "../../src/repositories/deliveries.repository.js";

import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

import {
  ROLES,
  ORDER_STATUS,
  DELIVERY_STATUS
} from "../../src/constants/index.js";

const api = request(app);
const endpoint = "/api/deliveries";

const oid = () =>
  new mongoose.Types.ObjectId().toString();

const cookie = user =>
  "currentUser=" + generateToken(user);

describe("Envios - consultas funcionales y seguridad", function () {
  const userIds = [];
  const orderIds = [];
  const deliveryIds = [];

  const states = [
    "PENDING",
    "CONFIRMED",
    "PREPARING",
    "IN_TRANSIT",
    "OUT_FOR_DELIVERY",
    "FAILED",
    "DELIVERED",
    "CANCELLED"
  ];

  const byStatus = new Map();

  let admin;
  let customer;
  let otherCustomer;
  let driver;
  let otherDriver;
  let organizer;
  let revokedAdmin;
  let removedAdmin;
  let removedCookie;
  let order;
  let delivery;
  let legacy;
  let adminCookie;

  async function createUser(name, role) {
    assertTestDatabase();

    const user = await User.create({
      first_name: name,
      last_name: "DeliveryReading",
      email: `${name.toLowerCase()}-${oid()}@example.com`,
      password: "testing-only-not-for-login",
      role
    });

    userIds.push(user._id);

    return user;
  }

  async function createOrder(owner) {
    assertTestDatabase();

    const created = await Order.create({
      user: owner._id,
      products: [],
      total: 1500,
      status: ORDER_STATUS.PENDING
    });

    orderIds.push(created._id);

    return created;
  }

  async function createDelivery(status, overrides = {}) {
    assertTestDatabase();

    const created = await Delivery.create({
      order: order._id,
      driver: driver._id,
      status,
      ...overrides
    });

    deliveryIds.push(created._id);

    return created;
  }

  function get(id, authCookie = adminCookie) {
    assertTestDatabase();

    let operation = api.get(
      `${endpoint}/${id}`
    );

    if (authCookie !== null) {
      operation = operation.set(
        "Cookie",
        authCookie
      );
    }

    return operation;
  }

  function list(query = {}, authCookie = adminCookie) {
    assertTestDatabase();

    let operation = api.get(endpoint).query(query);

    if (authCookie !== null) {
      operation = operation.set(
        "Cookie",
        authCookie
      );
    }

    return operation;
  }

  function expectError(response, status, code) {
    expect(response.status).to.equal(status);

    expect(response.body).to.include({
      status: "error",
      code
    });

    expect(response.body.message).to.be.a("string");
    expect(response.body).to.not.have.property("payload");
    expect(response.body).to.not.have.property("stack");
  }

  before(async function () {
    assertTestDatabase();

    admin = await createUser("Admin", ROLES.ADMIN);

    customer = await createUser(
      "Customer",
      ROLES.USER
    );

    otherCustomer = await createUser(
      "OtherCustomer",
      ROLES.USER
    );

    driver = await createUser(
      "Driver",
      ROLES.DRIVER
    );

    otherDriver = await createUser(
      "OtherDriver",
      ROLES.DRIVER
    );

    organizer = await createUser(
      "Organizer",
      ROLES.ORGANIZER
    );

    revokedAdmin = await createUser(
      "RevokedAdmin",
      ROLES.ADMIN
    );

    removedAdmin = await createUser(
      "RemovedAdmin",
      ROLES.ADMIN
    );

    adminCookie = cookie(admin);
    removedCookie = cookie(removedAdmin);

    await User.deleteOne({
      _id: removedAdmin._id
    });

    order = await createOrder(customer);

    expect(
      Object.values(DELIVERY_STATUS).sort()
    ).to.deep.equal([...states].sort());

    for (const status of states) {
      const created = await createDelivery(status);

      byStatus.set(status, created);
    }

    delivery = byStatus.get(
      DELIVERY_STATUS.PENDING
    );

    await Delivery.collection.updateOne(
      { _id: delivery._id },
      {
        $set: {
          proofs: [{
            path: "/private/test-proof.pdf",
            filename: "private-test.pdf"
          }],
          internalTestingField: "PRIVATE_FIELD"
        }
      }
    );

    legacy = await createDelivery(
      DELIVERY_STATUS.PENDING
    );

    await Delivery.collection.updateOne(
      { _id: legacy._id },
      {
        $unset: {
          trackingCode: "",
          estimatedDeliveryAt: "",
          shippedAt: "",
          deliveredAt: "",
          cancelledAt: "",
          trackingHistory: ""
        }
      }
    );
  });

  after(async function () {
    assertTestDatabase();

    await Delivery.deleteMany({
      _id: { $in: deliveryIds }
    });

    await Order.deleteMany({
      _id: { $in: orderIds }
    });

    await User.deleteMany({
      _id: { $in: userIds }
    });
  });

  // GRUPO 1: CONSULTA Y CONTRATO HTTP (6)

  it("01 - ADMIN consulta envio existente", async function () {
    const res = await get(delivery._id);

    expect(res.status).to.equal(200);
    expect(res.body.status).to.equal("success");

    expect(res.body.payload._id).to.equal(
      String(delivery._id)
    );
  });

  it("02 - Devuelve referencias y tracking persistidos", async function () {
    const res = await get(delivery._id);

    expect(res.status).to.equal(200);

    expect(res.body.payload).to.include({
      order: String(order._id),
      driver: String(driver._id),
      status: DELIVERY_STATUS.PENDING,
      trackingCode: delivery.trackingCode
    });
  });

  it("03 - Mantiene contrato JSON de consulta", async function () {
    const res = await get(delivery._id);

    expect(res.status).to.equal(200);

    expect(res.headers["content-type"]).to.match(
      /application\/json/
    );

    expect(res.body).to.have.all.keys(
      "status",
      "payload"
    );

    expect(res.body.payload).to.have.all.keys(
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
    );
  });

  it("04 - Excluye datos internos y rutas de archivos", async function () {
    const res = await get(delivery._id);

    expect(res.status).to.equal(200);

    const payload = res.body.payload;

    for (const field of [
      "__v",
      "proofs",
      "trackingHistory",
      "password",
      "internalTestingField"
    ]) {
      expect(payload).to.not.have.property(field);
    }

    expect(JSON.stringify(res.body)).to.not.include(
      "/private/test-proof.pdf"
    );

    expect(JSON.stringify(res.body)).to.not.include(
      "PRIVATE_FIELD"
    );
  });

  it("05 - Rechaza identificador invalido", async function () {
    expectError(
      await get("invalid"),
      400,
      "VALIDATION_ERROR"
    );
  });

  it("06 - Normaliza campos opcionales de registros antiguos", async function () {
    const res = await get(legacy._id);

    expect(res.status).to.equal(200);

    for (const field of [
      "trackingCode",
      "estimatedDeliveryAt",
      "shippedAt",
      "deliveredAt",
      "cancelledAt"
    ]) {
      expect(res.body.payload[field]).to.equal(null);
    }

    const stored = await Delivery.collection.findOne({
      _id: legacy._id
    });

    expect(stored).to.not.have.property(
      "trackingCode"
    );

    expect(stored).to.not.have.property(
      "trackingHistory"
    );
  });

  // GRUPO 2: AUTENTICACION Y PERMISOS (8)

  it("07 - Rechaza consulta sin autenticacion", async function () {
    expectError(
      await get(delivery._id, null),
      401,
      "UNAUTHORIZED"
    );
  });

  it("08 - Rechaza token invalido", async function () {
    expectError(
      await get(delivery._id, "currentUser=invalid"),
      401,
      "UNAUTHORIZED"
    );
  });

  it("09 - Rechaza token vencido", async function () {
    const token = jwt.sign(
      {
        id: String(admin._id),
        email: admin.email,
        role: ROLES.ADMIN
      },
      process.env.JWT_SECRET,
      { expiresIn: -60 }
    );

    expectError(
      await get(delivery._id, "currentUser=" + token),
      401,
      "UNAUTHORIZED"
    );
  });

  it("10 - Rechaza rol ORGANIZER", async function () {
    expectError(
      await get(delivery._id, cookie(organizer)),
      403,
      "FORBIDDEN"
    );
  });

  it("11 - Rechaza usuario eliminado", async function () {
    expectError(
      await get(delivery._id, removedCookie),
      401,
      "UNAUTHORIZED"
    );
  });

  it("12 - Rechaza administrador revocado", async function () {
    const previousCookie = cookie(revokedAdmin);

    await User.updateOne(
      { _id: revokedAdmin._id },
      { $set: { role: ROLES.USER } }
    );

    try {
      expectError(
        await get(delivery._id, previousCookie),
        403,
        "FORBIDDEN"
      );
    } finally {
      await User.updateOne(
        { _id: revokedAdmin._id },
        { $set: { role: ROLES.ADMIN } }
      );
    }
  });

  it("13 - Autoriza repartidor asignado", async function () {
    const res = await get(
      delivery._id,
      cookie(driver)
    );

    expect(res.status).to.equal(200);

    expect(res.body.payload.driver).to.equal(
      String(driver._id)
    );
  });

  it("14 - Autoriza titular del pedido", async function () {
    const res = await get(
      delivery._id,
      cookie(customer)
    );

    expect(res.status).to.equal(200);

    expect(res.body.payload.order).to.equal(
      String(order._id)
    );
  });

  // GRUPO 3: TITULARIDAD Y PREVENCION DE IDOR (6)

  it("15 - Rechaza repartidor no asignado", async function () {
    expectError(
      await get(delivery._id, cookie(otherDriver)),
      404,
      "RESOURCE_NOT_FOUND"
    );
  });

  it("16 - Rechaza usuario no titular", async function () {
    expectError(
      await get(delivery._id, cookie(otherCustomer)),
      404,
      "RESOURCE_NOT_FOUND"
    );
  });

  it("17 - Devuelve 404 para envio inexistente", async function () {
    expectError(
      await get(oid()),
      404,
      "RESOURCE_NOT_FOUND"
    );
  });

  it("18 - No revela existencia de envios ajenos", async function () {
    for (const actor of [
      otherCustomer,
      otherDriver
    ]) {
      const authCookie = cookie(actor);

      const forbidden = await get(
        delivery._id,
        authCookie
      );

      const missing = await get(
        oid(),
        authCookie
      );

      expectError(
        forbidden,
        404,
        "RESOURCE_NOT_FOUND"
      );

      expectError(
        missing,
        404,
        "RESOURCE_NOT_FOUND"
      );

      expect(forbidden.body).to.deep.equal(
        missing.body
      );
    }
  });

  it("19 - Verifica asignacion vigente del repartidor", async function () {
    await Delivery.updateOne(
      { _id: delivery._id },
      { $set: { driver: otherDriver._id } }
    );

    try {
      expectError(
        await get(delivery._id, cookie(driver)),
        404,
        "RESOURCE_NOT_FOUND"
      );

      const res = await get(
        delivery._id,
        cookie(otherDriver)
      );

      expect(res.status).to.equal(200);
    } finally {
      await Delivery.updateOne(
        { _id: delivery._id },
        { $set: { driver: driver._id } }
      );
    }
  });

  it("20 - Verifica titularidad vigente y pedido inexistente", async function () {
    await Order.updateOne(
      { _id: order._id },
      { $set: { user: otherCustomer._id } }
    );

    try {
      expectError(
        await get(delivery._id, cookie(customer)),
        404,
        "RESOURCE_NOT_FOUND"
      );

      const res = await get(
        delivery._id,
        cookie(otherCustomer)
      );

      expect(res.status).to.equal(200);

      await Delivery.updateOne(
        { _id: delivery._id },
        {
          $set: {
            order: new mongoose.Types.ObjectId()
          }
        }
      );

      expectError(
        await get(
          delivery._id,
          cookie(otherCustomer)
        ),
        404,
        "RESOURCE_NOT_FOUND"
      );
    } finally {
      await Delivery.updateOne(
        { _id: delivery._id },
        { $set: { order: order._id } }
      );

      await Order.updateOne(
        { _id: order._id },
        { $set: { user: customer._id } }
      );
    }
  });

  // GRUPO 4: FILTROS LOGISTICOS (8)

  for (const [index, status] of states.entries()) {
    it(
      `${21 + index} - Filtra estado ${status}`,
      async function () {
        const filters = {
          status,
          order: String(order._id),
          driver: String(driver._id)
        };

        const res = await list({
          ...filters,
          page: 1,
          limit: 10
        });

        expect(res.status).to.equal(200);
        expect(res.body.status).to.equal("success");

        expect(res.body.payload).to.be.an("array");

        expect(
          res.body.payload.map(item => item._id)
        ).to.include(
          String(byStatus.get(status)._id)
        );

        for (const item of res.body.payload) {
          expect(item).to.include(filters);
        }

        const total = await Delivery.countDocuments(
          filters
        );

        expect(res.body.pagination.total).to.equal(
          total
        );

        expect(res.body.payload).to.have.lengthOf(
          total
        );
      }
    );
  }

  // GRUPO 5: SEGURIDAD DEL LISTADO (5)

  it("29 - Rechaza administrador eliminado en listado", async function () {
    expectError(
      await list({}, removedCookie),
      401,
      "UNAUTHORIZED"
    );
  });

  it("30 - Rechaza administrador revocado en listado", async function () {
    const previousCookie = cookie(revokedAdmin);

    await User.updateOne(
      { _id: revokedAdmin._id },
      { $set: { role: ROLES.USER } }
    );

    try {
      expectError(
        await list({}, previousCookie),
        403,
        "FORBIDDEN"
      );
    } finally {
      await User.updateOne(
        { _id: revokedAdmin._id },
        { $set: { role: ROLES.ADMIN } }
      );
    }
  });

  it("31 - Restringe listado a ADMIN", async function () {
    for (const actor of [
      customer,
      driver,
      organizer
    ]) {
      expectError(
        await list({}, cookie(actor)),
        403,
        "FORBIDDEN"
      );
    }
  });

  it("32 - Rechaza estados invalidos y repetidos", async function () {
    for (const status of [
      "DESCONOCIDO",
      "",
      "pending",
      ["PENDING", "DELIVERED"]
    ]) {
      expectError(
        await list({ status }),
        400,
        "BAD_REQUEST"
      );
    }
  });

  it("33 - Conserva paginacion y proyeccion del listado", async function () {
    const filters = {
      order: String(order._id),
      driver: String(driver._id)
    };

    const first = await list({
      ...filters,
      page: 1,
      limit: 2
    });

    const second = await list({
      ...filters,
      page: 2,
      limit: 2
    });

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);

    expect(first.body.payload).to.have.lengthOf(2);
    expect(second.body.payload).to.have.lengthOf(2);

    const ids = [
      ...first.body.payload,
      ...second.body.payload
    ].map(item => item._id);

    expect(new Set(ids).size).to.equal(4);

    const expected = await Delivery.find(filters)
      .sort({ createdAt: -1, _id: -1 })
      .limit(4)
      .lean();

    expect(ids).to.deep.equal(
      expected.map(item => String(item._id))
    );

    for (const item of [
      ...first.body.payload,
      ...second.body.payload
    ]) {
      for (const field of [
        "__v",
        "proofs",
        "trackingHistory",
        "internalTestingField"
      ]) {
        expect(item).to.not.have.property(field);
      }
    }
  });

  // GRUPO 6: ERRORES INTERNOS (2)

  it("34 - Oculta errores internos de consulta individual", async function () {
    const original = deliveriesRepository.getById;

    const marker = "PRIVATE_READ_ERROR_12844";

    deliveriesRepository.getById = async () => {
      throw new Error(marker);
    };

    try {
      const res = await get(delivery._id);

      expectError(
        res,
        500,
        "INTERNAL_ERROR"
      );

      expect(JSON.stringify(res.body)).to.not.include(
        marker
      );
    } finally {
      deliveriesRepository.getById = original;
    }
  });

  it("35 - Oculta errores internos del listado", async function () {
    const original = deliveriesRepository.getAll;

    const marker = "PRIVATE_LIST_ERROR_12844";

    deliveriesRepository.getAll = async () => {
      throw new Error(marker);
    };

    try {
      const res = await list();

      expectError(
        res,
        500,
        "INTERNAL_ERROR"
      );

      expect(JSON.stringify(res.body)).to.not.include(
        marker
      );
    } finally {
      deliveriesRepository.getAll = original;
    }
  });
});
