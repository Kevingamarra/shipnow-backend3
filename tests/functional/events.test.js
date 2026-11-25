import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";
import app from "../../src/app.js";
import Event from "../../src/models/Event.js";
import User from "../../src/models/User.js";
import { ROLES, EVENT_STATUS } from "../../src/constants/index.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);

describe("Eventos - pruebas funcionales", function () {
  const eventIds = [];
  const suffix = new mongoose.Types.ObjectId().toString();
  const category = "testing-" + suffix;
  let organizer;

  before(async function () {
    assertTestDatabase();

    organizer = await User.create({
      first_name: "Organizador",
      last_name: "Testing",
      email: "events-" + suffix + "@example.com",
      password: "testing-only-not-for-login",
      role: ROLES.ORGANIZER
    });

    for (let i = 0; i < 3; i++) {
      const event = await Event.create({
        title: "Evento testing " + i,
        description: "Evento de prueba funcional",
        category,
        date: new Date(Date.UTC(2035, 0, i + 1)),
        location: i === 0 ? "Buenos Aires" : "Cordoba",
        capacity: 100,
        price: (i + 1) * 100,
        status: i === 0
          ? EVENT_STATUS.DRAFT
          : EVENT_STATUS.PUBLISHED,
        organizer: organizer._id
      });

      eventIds.push(event._id);
    }
  });

  after(async function () {
    assertTestDatabase();

    await Event.deleteMany({ _id: { $in: eventIds } });

    if (organizer) {
      await User.deleteOne({ _id: organizer._id });
    }
  });

  it("Aplica paginacion predeterminada de eventos", async function () {
    const response = await api.get("/api/events");

    expect(response.status).to.equal(200);
    expect(response.body.status).to.equal("success");
    expect(response.body.data).to.be.an("array");
    expect(response.body.data.length).to.be.at.most(10);
    expect(response.body.page).to.equal(1);
    expect(response.body.limit).to.equal(10);
  });

  it("Respeta el limite personalizado de eventos", async function () {
    const response = await api.get("/api/events")
      .query({ category, page: 1, limit: 1 });

    expect(response.status).to.equal(200);
    expect(response.body.data).to.have.lengthOf(1);
    expect(response.body.total).to.equal(3);
    expect(response.body.totalPages).to.equal(3);
  });

  it("Devuelve eventos diferentes entre paginas", async function () {
    const first = await api.get("/api/events")
      .query({ category, page: 1, limit: 1 });

    const second = await api.get("/api/events")
      .query({ category, page: 2, limit: 1 });

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);
    expect(first.body.data[0].id)
      .not.to.equal(second.body.data[0].id);
  });

  it("Filtra eventos por categoria", async function () {
    const response = await api.get("/api/events")
      .query({ category });

    expect(response.status).to.equal(200);
    expect(response.body.data).to.have.lengthOf(3);

    for (const event of response.body.data) {
      expect(event.category).to.equal(category);
    }
  });

  it("Filtra eventos por estado", async function () {
    const response = await api.get("/api/events")
      .query({ category, status: EVENT_STATUS.PUBLISHED });

    expect(response.status).to.equal(200);
    expect(response.body.data).to.have.lengthOf(2);

    for (const event of response.body.data) {
      expect(event.status).to.equal(EVENT_STATUS.PUBLISHED);
    }
  });

  it("Filtra eventos por ubicacion", async function () {
    const response = await api.get("/api/events")
      .query({ category, location: "Buenos Aires" });

    expect(response.status).to.equal(200);
    expect(response.body.data).to.have.lengthOf(1);
    expect(response.body.data[0].location)
      .to.equal("Buenos Aires");
  });

  it("Filtra eventos por rango de fechas", async function () {
    const response = await api.get("/api/events")
      .query({
        category,
        dateFrom: "2035-01-02",
        dateTo: "2035-01-03"
      });

    expect(response.status).to.equal(200);
    expect(response.body.data).to.have.lengthOf(2);
  });

  it("Ordena eventos y conserva el DTO del organizador", async function () {
    const response = await api.get("/api/events")
      .query({ category, sort: "price" });

    expect(response.status).to.equal(200);

    expect(response.body.data.map(event => event.price))
      .to.deep.equal([100, 200, 300]);

    for (const event of response.body.data) {
      expect(event.organizer._id)
        .to.equal(organizer._id.toString());

      expect(event.organizer.first_name)
        .to.equal("Organizador");

      expect(event.organizer).not.to.have.property("password");
      expect(event.organizer).not.to.have.property("documents");
      expect(event).not.to.have.property("__v");
      expect(event).to.have.property("id");
    }
  });

  it("Rechaza paginacion invalida de eventos", async function () {
    for (const [key, values] of [
      ["page", ["0", "-1", "1.5", "abc", "10001"]],
      ["limit", ["0", "-1", "1.5", "abc", "101"]]
    ]) {
      for (const value of values) {
        const response = await api.get("/api/events")
          .query({ [key]: value });

        expect(response.status).to.equal(400);
        expect(response.body.code).to.equal("BAD_REQUEST");
      }
    }
  });

  it("Rechaza filtros invalidos de eventos", async function () {
    for (const query of [
      { status: "INVALIDO" },
      { sort: "INVALIDO" },
      { sort: "" },
      { category: "" },
      { category: "a".repeat(151) },
      { location: " " },
      { dateFrom: "fecha-invalida" },
      { dateTo: "fecha-invalida" },
      { dateFrom: "2035-02-01", dateTo: "2035-01-01" }
    ]) {
      const response = await api.get("/api/events")
        .query(query);

      expect(response.status).to.equal(400);
      expect(response.body.code).to.equal("BAD_REQUEST");
    }
  });
});
