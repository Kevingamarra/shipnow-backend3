import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import request from "supertest";
import mongoose from "mongoose";

import app from "../../src/app.js";
import User from "../../src/models/User.js";
import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

import {
  parsePagination,
  buildPagination
} from "../../src/utils/pagination.js";

const api = request(app);

describe("Modulo 8 - Casos limite de paginacion", function () {

  let admin;
  let adminCookie;

  before(async function () {
    assertTestDatabase();

    admin = await User.create({
      first_name: "Pagination",
      last_name: "Testing",
      email: "pagination-" +
        new mongoose.Types.ObjectId() +
        "@example.com",
      password: "testing-only-not-for-login",
      role: "ADMIN"
    });

    adminCookie =
      "currentUser=" + generateToken(admin);
  });

  after(async function () {
    assertTestDatabase();

    if (admin) {
      await User.deleteOne({ _id: admin._id });
    }
  });

  it("Utiliza valores predeterminados sin parametros", function () {
    assert.deepEqual(
      parsePagination(),
      { page: 1, limit: 10, skip: 0 }
    );
  });

  it("Acepta los valores minimos permitidos", function () {
    assert.deepEqual(
      parsePagination({ page: "1", limit: "1" }),
      { page: 1, limit: 1, skip: 0 }
    );
  });

  it("Acepta los valores maximos permitidos", function () {
    assert.deepEqual(
      parsePagination({
        page: "10000",
        limit: "100"
      }),
      {
        page: 10000,
        limit: 100,
        skip: 999900
      }
    );
  });

  it("Calcula correctamente el desplazamiento", function () {
    assert.deepEqual(
      parsePagination({
        page: "4",
        limit: "25"
      }),
      { page: 4, limit: 25, skip: 75 }
    );
  });

  it("Rechaza formatos invalidos de pagina", function () {
    for (const page of [
      "",
      "0",
      "-1",
      "1.5",
      "01",
      "1e2",
      " 1",
      "1 ",
      "10001",
      "9007199254740993",
      null,
      true,
      1,
      {}
    ]) {
      assert.throws(() => parsePagination({ page }));
    }
  });

  it("Rechaza formatos invalidos de limite", function () {
    for (const limit of [
      "",
      "0",
      "-1",
      "1.5",
      "01",
      "1e2",
      " 10",
      "10 ",
      "101",
      "9007199254740993",
      null,
      true,
      10,
      {}
    ]) {
      assert.throws(() => parsePagination({ limit }));
    }
  });

  it("Rechaza parametros duplicados o multiples", async function () {
    assert.throws(() =>
      parsePagination({ page: ["1", "2"] })
    );

    assert.throws(() =>
      parsePagination({ limit: ["10", "20"] })
    );

    for (const query of [
      "page=1&page=2",
      "limit=10&limit=20"
    ]) {
      const response = await api.get(
        "/api/products?" + query
      );

      assert.equal(response.status, 400);
      assert.equal(response.body.code, "BAD_REQUEST");
    }
  });

  it("Calcula metadatos para una coleccion vacia", function () {
    assert.deepEqual(
      buildPagination({
        page: 1,
        limit: 10,
        total: 0
      }),
      {
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 0,
        hasPrevPage: false,
        hasNextPage: false
      }
    );
  });

  it("Calcula metadatos de la primera pagina", function () {
    const result = buildPagination({
      page: 1,
      limit: 10,
      total: 25
    });

    assert.equal(result.totalPages, 3);
    assert.equal(result.hasPrevPage, false);
    assert.equal(result.hasNextPage, true);
  });

  it("Calcula metadatos de una pagina intermedia", function () {
    const result = buildPagination({
      page: 2,
      limit: 10,
      total: 25
    });

    assert.equal(result.totalPages, 3);
    assert.equal(result.hasPrevPage, true);
    assert.equal(result.hasNextPage, true);
  });

  it("Calcula metadatos de la ultima pagina", function () {
    const result = buildPagination({
      page: 3,
      limit: 10,
      total: 25
    });

    assert.equal(result.totalPages, 3);
    assert.equal(result.hasPrevPage, true);
    assert.equal(result.hasNextPage, false);
  });

  it("Calcula metadatos de una pagina fuera del rango", function () {
    const result = buildPagination({
      page: 4,
      limit: 10,
      total: 25
    });

    assert.equal(result.totalPages, 3);
    assert.equal(result.hasNextPage, false);
    assert.equal(result.hasPrevPage, true);
  });

  for (const endpoint of [
    "/api/users",
    "/api/orders",
    "/api/deliveries",
    "/api/carts",
    "/api/products",
    "/api/events"
  ]) {
    it("Devuelve una pagina vacia en " + endpoint, async function () {

      const response = await api
        .get(endpoint)
        .query({ page: 10000, limit: 100 })
        .set("Cookie", adminCookie);

      assert.equal(response.status, 200);

      const items = endpoint === "/api/events"
        ? response.body.data
        : response.body.payload;

      assert.ok(Array.isArray(items));
      assert.equal(items.length, 0);

      const pagination =
        response.body.pagination || response.body;

      assert.equal(pagination.page, 10000);

      if (endpoint !== "/api/products") {
        assert.equal(pagination.limit, 100);
      }

      if (endpoint !== "/api/events") {
        assert.equal(pagination.hasNextPage, false);
      }

      assert.ok(pagination.totalPages < 10000);
    });
  }
});
