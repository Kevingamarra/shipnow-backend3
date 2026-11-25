import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";
import app from "../../src/app.js";
import Product from "../../src/models/Product.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);

describe("Productos - pruebas funcionales", function () {
  const productIds = [];
  const category = "testing-" + new mongoose.Types.ObjectId();

  before(async function () {
    assertTestDatabase();

    for (const price of [100, 200, 300]) {
      const product = await Product.create({
        name: "Producto testing " + price,
        price,
        category,
        subcat: "functional"
      });

      productIds.push(product._id);
    }
  });

  after(async function () {
    assertTestDatabase();
    await Product.deleteMany({ _id: { $in: productIds } });
  });

  it("GET /api/products aplica paginacion predeterminada", async function () {
    const response = await api.get("/api/products");

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.be.an("array");
    expect(response.body.payload.length).to.be.at.most(10);
    expect(response.body.page).to.equal(1);
  });

  it("GET /api/products respeta el limite solicitado", async function () {
    const response = await api.get("/api/products")
      .query({ query: category, page: 1, limit: 1 });

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.have.lengthOf(1);
    expect(response.body.totalPages).to.equal(3);
    expect(response.body.hasNextPage).to.equal(true);
  });

  it("GET /api/products filtra por categoria", async function () {
    const response = await api.get("/api/products")
      .query({ query: category });

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.have.lengthOf(3);

    for (const product of response.body.payload) {
      expect(product.category).to.equal(category);
    }
  });

  it("GET /api/products ordena por precio", async function () {
    for (const sort of ["asc", "desc"]) {
      const response = await api.get("/api/products")
        .query({ query: category, sort });

      expect(response.status).to.equal(200);

      const prices = response.body.payload.map(p => p.price);

      expect(prices).to.deep.equal(
        sort === "asc" ? [100, 200, 300] : [300, 200, 100]
      );
    }
  });

  it("GET /api/products conserva filtros en los enlaces", async function () {
    const response = await api.get("/api/products")
      .query({ query: category, sort: "desc", limit: 1, page: 2 });

    expect(response.status).to.equal(200);

    for (const [link, page] of [
      [response.body.prevLink, "1"],
      [response.body.nextLink, "3"]
    ]) {
      const url = new URL(link, "http://localhost");

      expect(url.pathname).to.equal("/api/products");
      expect(url.searchParams.get("page")).to.equal(page);
      expect(url.searchParams.get("limit")).to.equal("1");
      expect(url.searchParams.get("sort")).to.equal("desc");
      expect(url.searchParams.get("query")).to.equal(category);
    }
  });

  it("GET /api/products rechaza paginacion invalida", async function () {
    for (const [key, values] of [
      ["page", ["0", "-1", "1.5", "abc", "10001"]],
      ["limit", ["0", "-1", "1.5", "abc", "101"]]
    ]) {
      for (const value of values) {
        const response = await api.get("/api/products")
          .query({ [key]: value });

        expect(response.status).to.equal(400);
        expect(response.body.code).to.equal("BAD_REQUEST");
      }
    }
  });

  it("GET /api/products rechaza filtros invalidos", async function () {
    for (const query of [
      { sort: "invalid" },
      { sort: "" },
      { query: "" },
      { query: " " },
      { query: "a".repeat(101) }
    ]) {
      const response = await api.get("/api/products").query(query);

      expect(response.status).to.equal(400);
      expect(response.body.code).to.equal("BAD_REQUEST");
    }
  });

  it("GET /api/products devuelve paginas diferentes", async function () {
    const first = await api.get("/api/products")
      .query({ query: category, page: 1, limit: 1 });

    const second = await api.get("/api/products")
      .query({ query: category, page: 2, limit: 1 });

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);

    expect(first.body.payload[0]._id)
      .not.to.equal(second.body.payload[0]._id);

    expect(second.body.hasPrevPage).to.equal(true);
  });
});
