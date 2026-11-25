import ticketsRepository from "../../src/repositories/tickets.repository.js";
import { describe, it, before, after } from "mocha";
import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";
import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Event from "../../src/models/Event.js";
import Ticket from "../../src/models/Ticket.js";
import { generateToken } from "../../src/utils/jwt.js";
import {
  ROLES,
  EVENT_STATUS,
  TICKET_STATUS
} from "../../src/constants/index.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);

describe("Tickets - pruebas funcionales", function () {
  const userIds = [];
  const eventIds = [];
  const ticketIds = [];
  const suffix = new mongoose.Types.ObjectId().toString();

  let owner;
  let otherUser;
  let organizer;
  let otherOrganizer;
  let admin;
  let event;

  const cookie = user => "currentUser=" + generateToken(user);

  before(async function () {
    assertTestDatabase();

    const createUser = async (name, role) => {
      const user = await User.create({
        first_name: name,
        last_name: "Testing",
        email: name.toLowerCase() + "-" + suffix + "@example.com",
        password: "testing-only-not-for-login",
        role
      });

      userIds.push(user._id);
      return user;
    };

    owner = await createUser("Owner", ROLES.USER);
    otherUser = await createUser("OtherUser", ROLES.USER);
    organizer = await createUser("Organizer", ROLES.ORGANIZER);
    otherOrganizer = await createUser("OtherOrganizer", ROLES.ORGANIZER);
    admin = await createUser("Admin", ROLES.ADMIN);

    for (let i = 0; i < 3; i++) {
      const createdEvent = await Event.create({
        title: "Evento tickets " + i,
        description: "Evento de prueba funcional",
        category: "testing-" + suffix,
        date: new Date(Date.UTC(2035, 0, i + 1)),
        location: "Buenos Aires",
        capacity: 10,
        price: 100,
        status: EVENT_STATUS.PUBLISHED,
        organizer: organizer._id
      });

      eventIds.push(createdEvent._id);

      if (i === 0) event = createdEvent;

      const ticket = await Ticket.create({
        user: owner._id,
        event: createdEvent._id,
        quantity: 2,
        status: TICKET_STATUS.CONFIRMED,
        reservationCode: suffix + "-owner-" + i
      });

      ticketIds.push(ticket._id);
    }

    const otherTicket = await Ticket.create({
      user: otherUser._id,
      event: event._id,
      quantity: 3,
      status: TICKET_STATUS.PENDING,
      reservationCode: suffix + "-other"
    });

    ticketIds.push(otherTicket._id);
  });

  after(async function () {
    assertTestDatabase();

    await Ticket.deleteMany({ _id: { $in: ticketIds } });
    await Event.deleteMany({ _id: { $in: eventIds } });
    await User.deleteMany({ _id: { $in: userIds } });
  });

  it("Rechaza tickets personales sin autenticacion", async function () {
    const response = await api.get("/api/tickets/my-tickets");

    expect(response.status).to.equal(401);
  });

  it("Rechaza tokens invalidos en tickets personales", async function () {
    const response = await api
      .get("/api/tickets/my-tickets")
      .set("Cookie", "currentUser=token-invalido");

    expect(response.status).to.equal(401);
  });

  it("Devuelve exclusivamente los tickets del usuario autenticado", async function () {
    const response = await api
      .get("/api/tickets/my-tickets")
      .set("Cookie", cookie(owner));

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.have.lengthOf(3);
    expect(response.body.pagination.total).to.equal(3);

    for (const ticket of response.body.payload) {
      expect(ticket.user.id).to.equal(owner._id.toString());
    }
  });

  it("Rechaza tickets de eventos sin autenticacion", async function () {
    const response = await api
      .get("/api/events/" + event._id + "/tickets");

    expect(response.status).to.equal(401);
  });

  it("Rechaza usuarios comunes en tickets de eventos", async function () {
    const response = await api
      .get("/api/events/" + event._id + "/tickets")
      .set("Cookie", cookie(owner));

    expect(response.status).to.equal(403);
  });

  it("Rechaza organizadores ajenos al evento", async function () {
    const response = await api
      .get("/api/events/" + event._id + "/tickets")
      .set("Cookie", cookie(otherOrganizer));

    expect(response.status).to.equal(403);
  });

  it("Permite consultar tickets al organizador propietario", async function () {
    const response = await api
      .get("/api/events/" + event._id + "/tickets")
      .set("Cookie", cookie(organizer));

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.have.lengthOf(2);
    expect(response.body.pagination.total).to.equal(2);
  });

  it("Permite consultar tickets de eventos al administrador", async function () {
    const response = await api
      .get("/api/events/" + event._id + "/tickets")
      .set("Cookie", cookie(admin));

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.have.lengthOf(2);
  });

  it("Devuelve 404 al consultar tickets de un evento inexistente", async function () {
    const id = new mongoose.Types.ObjectId();

    const response = await api
      .get("/api/events/" + id + "/tickets")
      .set("Cookie", cookie(admin));

    expect(response.status).to.equal(404);
    expect(response.body.code).to.equal("EVENT_NOT_FOUND");
  });

  it("Aplica paginacion predeterminada de tickets personales", async function () {
    const response = await api
      .get("/api/tickets/my-tickets")
      .set("Cookie", cookie(owner));

    expect(response.status).to.equal(200);
    expect(response.body.pagination).to.deep.equal({
      page: 1,
      limit: 10,
      total: 3,
      totalPages: 1,
      hasPrevPage: false,
      hasNextPage: false
    });
  });

  it("Respeta el limite personalizado de tickets personales", async function () {
    const response = await api
      .get("/api/tickets/my-tickets?page=1&limit=1")
      .set("Cookie", cookie(owner));

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.have.lengthOf(1);
    expect(response.body.pagination.total).to.equal(3);
    expect(response.body.pagination.totalPages).to.equal(3);
    expect(response.body.pagination.hasNextPage).to.equal(true);
  });

  it("Devuelve tickets personales diferentes entre paginas", async function () {
    const first = await api
      .get("/api/tickets/my-tickets?page=1&limit=1")
      .set("Cookie", cookie(owner));

    const second = await api
      .get("/api/tickets/my-tickets?page=2&limit=1")
      .set("Cookie", cookie(owner));

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);
    expect(first.body.payload).to.have.lengthOf(1);
    expect(second.body.payload).to.have.lengthOf(1);
    expect(first.body.payload[0].id).to.be.a("string");
    expect(second.body.payload[0].id).to.be.a("string");
    expect(first.body.payload[0].id)
      .to.not.equal(second.body.payload[0].id);
    expect(second.body.pagination.hasPrevPage).to.equal(true);
  });

  it("Devuelve una pagina vacia cuando no existen mas tickets", async function () {
    const response = await api
      .get("/api/tickets/my-tickets?page=4&limit=1")
      .set("Cookie", cookie(owner));

    expect(response.status).to.equal(200);
    expect(response.body.payload).to.have.lengthOf(0);
    expect(response.body.pagination.total).to.equal(3);
    expect(response.body.pagination.hasNextPage).to.equal(false);
  });

  it("Aplica paginacion predeterminada de tickets por evento", async function () {
    const response = await api
      .get("/api/events/" + event._id + "/tickets")
      .set("Cookie", cookie(organizer));

    expect(response.status).to.equal(200);
    expect(response.body.pagination).to.deep.equal({
      page: 1,
      limit: 10,
      total: 2,
      totalPages: 1,
      hasPrevPage: false,
      hasNextPage: false
    });
  });

  it("Pagina correctamente los tickets de un evento", async function () {
    const endpoint = "/api/events/" + event._id + "/tickets";

    const first = await api
      .get(endpoint + "?page=1&limit=1")
      .set("Cookie", cookie(organizer));

    const second = await api
      .get(endpoint + "?page=2&limit=1")
      .set("Cookie", cookie(organizer));

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);
    expect(first.body.payload).to.have.lengthOf(1);
    expect(second.body.payload).to.have.lengthOf(1);
    expect(first.body.payload[0].id).to.be.a("string");
    expect(second.body.payload[0].id).to.be.a("string");
    expect(first.body.payload[0].id)
      .to.not.equal(second.body.payload[0].id);
    expect(first.body.pagination.totalPages).to.equal(2);
    expect(second.body.pagination.hasNextPage).to.equal(false);
  });

  it("Rechaza paginas invalidas en ambos listados de tickets", async function () {
    const endpoints = [
      ["/api/tickets/my-tickets", owner],
      ["/api/events/" + event._id + "/tickets", organizer]
    ];

    for (const [endpoint, user] of endpoints) {
      for (const page of ["0", "-1", "1.5", "abc", "10001"]) {
        const response = await api
          .get(endpoint + "?page=" + page)
          .set("Cookie", cookie(user));

        expect(response.status).to.equal(400);
        expect(response.body.code).to.equal("BAD_REQUEST");
      }
    }
  });

  it("Rechaza limites invalidos en ambos listados de tickets", async function () {
    const endpoints = [
      ["/api/tickets/my-tickets", owner],
      ["/api/events/" + event._id + "/tickets", organizer]
    ];

    for (const [endpoint, user] of endpoints) {
      for (const limit of ["0", "-1", "1.5", "abc", "101"]) {
        const response = await api
          .get(endpoint + "?limit=" + limit)
          .set("Cookie", cookie(user));

        expect(response.status).to.equal(400);
        expect(response.body.code).to.equal("BAD_REQUEST");
      }
    }
  });


  it("Calcula correctamente los cupos ocupados", async function () {
    const occupied = await ticketsRepository
      .getOccupiedSeatsByEvent(event._id.toString());

    expect(occupied).to.equal(5);
  });

  it("Devuelve cero cupos ocupados cuando no existen tickets", async function () {
    const id = new mongoose.Types.ObjectId();

    const occupied = await ticketsRepository
      .getOccupiedSeatsByEvent(id.toString());

    expect(occupied).to.equal(0);
  });

  it("Excluye los tickets cancelados del calculo de disponibilidad", async function () {
    const cancelled = await Ticket.create({
      user: admin._id,
      event: event._id,
      quantity: 4,
      status: TICKET_STATUS.CANCELLED,
      reservationCode: suffix + "-cancelled",
      cancelledAt: new Date()
    });

    ticketIds.push(cancelled._id);

    try {
      const occupied = await ticketsRepository
        .getOccupiedSeatsByEvent(event._id.toString());

      expect(occupied).to.equal(5);
    } finally {
      await Ticket.deleteOne({ _id: cancelled._id });
    }
  });

  it("Calcula los cupos de cada evento de forma independiente", async function () {
    const first = await ticketsRepository
      .getOccupiedSeatsByEvent(eventIds[0].toString());

    const second = await ticketsRepository
      .getOccupiedSeatsByEvent(eventIds[1].toString());

    const third = await ticketsRepository
      .getOccupiedSeatsByEvent(eventIds[2].toString());

    expect(first).to.equal(5);
    expect(second).to.equal(2);
    expect(third).to.equal(2);
  });

  it("Rechaza reservas que superan los cupos disponibles", async function () {
    const before = await Ticket.countDocuments({
      event: event._id
    });

    const response = await api
      .post("/api/events/" + event._id + "/tickets")
      .set("Cookie", cookie(admin))
      .send({ quantity: 6 });

    expect(response.status).to.equal(409);
    expect(response.body.code).to.equal("INSUFFICIENT_CAPACITY");

    const after = await Ticket.countDocuments({
      event: event._id
    });

    expect(after).to.equal(before);
  });

  it("Rechaza reservas activas duplicadas", async function () {
    const response = await api
      .post("/api/events/" + event._id + "/tickets")
      .set("Cookie", cookie(owner))
      .send({ quantity: 1 });

    expect(response.status).to.equal(409);
    expect(response.body.code).to.equal("DUPLICATE_ACTIVE_TICKET");
  });

  it("Rechaza cantidades invalidas de tickets", async function () {
    for (const quantity of [0, -1, 1.5, "abc", null]) {
      const response = await api
        .post("/api/events/" + event._id + "/tickets")
        .set("Cookie", cookie(admin))
        .send({ quantity });

      expect(response.status).to.equal(400);
      expect(response.body.code).to.equal("INVALID_TICKET_QUANTITY");
    }
  });

});
