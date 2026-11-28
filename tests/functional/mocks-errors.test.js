import { describe, it } from "mocha";
import { expect } from "chai";
import request from "supertest";
import express from "express";

import app from "../../src/app.js";
import mocksService from "../../src/services/mocks.service.js";
import mocksRepository from "../../src/repositories/mocks.repository.js";

import CustomError from "../../src/errors/CustomError.js";
import { createHttpError } from "../../src/utils/httpError.js";
import errorHandler from "../../src/middlewares/errorHandler.js";

import User from "../../src/models/User.js";
import Product from "../../src/models/Product.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";

import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);

function assertError(response, status, code) {
  expect(response.status).to.equal(status);

  expect(response.body).to.have.all.keys(
    "status",
    "code",
    "message"
  );

  expect(response.body.status).to.equal("error");
  expect(response.body.code).to.equal(code);
  expect(response.body.message).to.be.a("string").and.not.empty;
}

describe("Mocks - validacion estricta", function () {
  for (const value of [
    null,
    true,
    false,
    [],
    [1],
    {},
    "",
    " ",
    "01",
    "1.0",
    "1e1",
    "0x10",
    " 1 ",
    0,
    -1,
    1.5,
    101,
    NaN,
    Infinity
  ]) {
    it("Rechaza cantidad " + String(value), function () {
      expect(() => mocksService.validateQty(value))
        .to.throw(CustomError)
        .with.property("code", "INVALID_MOCK_QTY");
    });
  }

  for (const value of [1, 10, 100, "1", "10", "100"]) {
    it("Acepta cantidad " + JSON.stringify(value), function () {
      expect(mocksService.validateQty(value))
        .to.equal(Number(value));
    });
  }

  it("Conserva cantidad predeterminada", function () {
    expect(mocksService.validateQty()).to.equal(1);
  });

  it("Rechaza parametros duplicados", async function () {
    const response = await api.get(
      "/api/mocks/users?qty=1&qty=2"
    );

    assertError(response, 400, "INVALID_MOCK_QTY");
  });

  it("Rechaza notacion exponencial HTTP", async function () {
    const response = await api.get(
      "/api/mocks/orders?qty=1e1"
    );

    assertError(response, 400, "INVALID_MOCK_QTY");
  });
});

describe("Mocks - integridad de datos", function () {
  it("Genera correos unicos sin exponer contrasenas", async function () {
    const response = await api
      .get("/api/mocks/users")
      .query({ qty: 10 });

    expect(response.status).to.equal(200);

    const users = response.body.payload;

    expect(users).to.have.lengthOf(10);
    expect(new Set(users.map(user => user.email)).size)
      .to.equal(10);

    for (const user of users) {
      expect(user.role).to.equal("USER");
      expect(user.email).to.match(/@example\.test$/);
      expect(user).not.to.have.property("password");
    }
  });

  it("Genera repartidores con rol correcto", async function () {
    const response = await api
      .get("/api/mocks/drivers")
      .query({ qty: 3 });

    expect(response.status).to.equal(200);

    for (const driver of response.body.payload) {
      expect(driver.role).to.equal("DRIVER");
      expect(driver).not.to.have.property("password");
    }
  });

  it("Genera pedidos no vacios", async function () {
    const response = await api
      .get("/api/mocks/orders")
      .query({ qty: 3 });

    expect(response.status).to.equal(200);

    for (const order of response.body.payload) {
      expect(order.products).to.have.lengthOf(1);
      expect(order.products[0].product)
        .to.match(/^[a-f0-9]{24}$/);

      expect(order.products[0].quantity).to.equal(1);
      expect(order.total).to.equal(1000);
      expect(order.status).to.equal("PENDING");
    }
  });

  it("Genera tracking unico e historial inicial", async function () {
    const response = await api
      .get("/api/mocks/deliveries")
      .query({ qty: 20 });

    expect(response.status).to.equal(200);

    const deliveries = response.body.payload;

    expect(new Set(
      deliveries.map(delivery => delivery.trackingCode)
    ).size).to.equal(20);

    for (const delivery of deliveries) {
      expect(delivery.trackingCode)
        .to.match(/^SN-[A-F0-9]{16}$/);

      expect(delivery.status).to.equal("PENDING");
      expect(delivery.trackingHistory).to.have.lengthOf(1);
      expect(delivery.trackingHistory[0].status)
        .to.equal("PENDING");

      expect(delivery.trackingHistory[0].previousStatus)
        .to.equal(null);

      expect(delivery.trackingHistory[0].occurredAt)
        .to.equal(delivery.createdAt);

      expect(delivery.proofs).to.deep.equal([]);
    }
  });

  it("GET de mocks no persiste documentos", async function () {
    assertTestDatabase();

    const models = [User, Product, Order, Delivery];

    const before = await Promise.all(
      models.map(model => model.countDocuments())
    );

    for (const resource of [
      "users",
      "drivers",
      "orders",
      "deliveries"
    ]) {
      const response = await api
        .get("/api/mocks/" + resource)
        .query({ qty: 2 });

      expect(response.status).to.equal(200);
    }

    const after = await Promise.all(
      models.map(model => model.countDocuments())
    );

    expect(after).to.deep.equal(before);
  });

  it("Seed revierte todas las entidades ante un fallo", async function () {
    assertTestDatabase();

    const models = [User, Product, Order, Delivery];

    const before = await Promise.all(
      models.map(model => model.countDocuments())
    );

    const original = mocksRepository.insertDeliveries;

    try {
      mocksRepository.insertDeliveries = async () => {
        throw new Error("PRIVATE_SEED_MARKER");
      };

      const response = await api
        .post("/api/mocks/seed")
        .query({ qty: 1 });

      assertError(response, 500, "MOCK_SEED_FAILED");

      expect(JSON.stringify(response.body))
        .not.to.include("PRIVATE_SEED_MARKER");

      const after = await Promise.all(
        models.map(model => model.countDocuments())
      );

      expect(after).to.deep.equal(before);
    } finally {
      mocksRepository.insertDeliveries = original;
    }
  });
});

describe("Errores - contratos HTTP", function () {
  it("JSON malformado devuelve 400", async function () {
    const response = await api
      .post("/api/sessions/register")
      .set("Content-Type", "application/json")
      .send('{"email":');

    assertError(response, 400, "INVALID_JSON");
  });

  it("JSON superior al limite devuelve 413", async function () {
    const response = await api
      .post("/api/sessions/register")
      .send({ data: "a".repeat(200 * 1024) });

    assertError(response, 413, "PAYLOAD_TOO_LARGE");
  });

  it("Codificacion no soportada devuelve 415", async function () {
    const response = await api
      .post("/api/sessions/register")
      .set("Content-Type", "application/json")
      .set("Content-Encoding", "unsupported")
      .send("{}");

    assertError(response, 415, "UNSUPPORTED_ENCODING");
  });

  it("Ruta inexistente conserva formato estandar", async function () {
    const response = await api.get(
      "/api/route-that-does-not-exist"
    );

    assertError(response, 404, "RESOURCE_NOT_FOUND");
  });

  for (const code of [
    "__proto__",
    "constructor",
    "toString",
    "UNKNOWN_ERROR"
  ]) {
    it("Rechaza codigo no registrado " + code, function () {
      expect(() => createHttpError(400, "Invalid", code))
        .to.throw(Error);

      const error = new CustomError({
        code,
        status: 400,
        message: "PRIVATE_MARKER"
      });

      expect(error.code).to.equal("INTERNAL_ERROR");
      expect(error.status).to.equal(500);
      expect(error.message).not.to.include("PRIVATE_MARKER");
    });
  }

  it("Oculta detalles internos de errores personalizados 500", async function () {
    const isolated = express();

    isolated.get("/", (req, res, next) => {
      next(createHttpError(
        500,
        "PRIVATE_INTERNAL_MARKER",
        "INTERNAL_ERROR"
      ));
    });

    isolated.use(errorHandler);

    const response = await request(isolated).get("/");

    assertError(response, 500, "INTERNAL_ERROR");

    expect(JSON.stringify(response.body))
      .not.to.include("PRIVATE_INTERNAL_MARKER");
  });

  it("Oculta detalles de errores inesperados", async function () {
    const isolated = express();

    isolated.get("/", () => {
      throw new Error("PRIVATE_UNEXPECTED_MARKER");
    });

    isolated.use(errorHandler);

    const response = await request(isolated).get("/");

    assertError(response, 500, "INTERNAL_ERROR");

    expect(JSON.stringify(response.body))
      .not.to.include("PRIVATE_UNEXPECTED_MARKER");
  });

  it("Conserva mensajes de validacion controlados", async function () {
    const isolated = express();

    isolated.get("/", (req, res, next) => {
      next(createHttpError(
        400,
        "Campo obligatorio",
        "VALIDATION_ERROR"
      ));
    });

    isolated.use(errorHandler);

    const response = await request(isolated).get("/");

    assertError(response, 400, "VALIDATION_ERROR");
    expect(response.body.message).to.equal("Campo obligatorio");
  });

  it("Normaliza conflictos de MongoDB", async function () {
    const isolated = express();

    isolated.get("/", () => {
      const error = new Error("PRIVATE_DUPLICATE_MARKER");
      error.code = 11000;
      throw error;
    });

    isolated.use(errorHandler);

    const response = await request(isolated).get("/");

    assertError(response, 409, "RESOURCE_CONFLICT");

    expect(JSON.stringify(response.body))
      .not.to.include("PRIVATE_DUPLICATE_MARKER");
  });
});
