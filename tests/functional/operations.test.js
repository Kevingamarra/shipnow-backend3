import assert from "node:assert/strict";
import mongoose from "mongoose";
import request from "supertest";

import app from "../../src/app.js";
import Product from "../../src/models/Product.js";
import Cart from "../../src/models/Cart.js";
import Event from "../../src/models/Event.js";
import Ticket from "../../src/models/Ticket.js";
import User from "../../src/models/User.js";

import { generateToken } from "../../src/utils/jwt.js";
import ticketsRepository from "../../src/repositories/tickets.repository.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

import {
  ROLES,
  EVENT_STATUS,
  TICKET_STATUS
} from "../../src/constants/index.js";

const api = request(app);
const objectId = () => new mongoose.Types.ObjectId();
const cookie = user => "currentUser=" + generateToken(user);

describe("Modulo 8 - Operaciones funcionales restantes", function () {
  this.timeout(15000);

  const suffix = objectId().toString();
  const category = "operations-" + suffix;

  const cartIds = [];
  const userIds = [];

  let product;
  let secondProduct;
  let organizer;
  let otherOrganizer;
  let admin;
  let owner;
  let otherUser;

  const productData = (overrides = {}) => ({
    name: "Producto funcional " + suffix,
    price: 1500,
    category,
    subcat: "testing",
    ...overrides
  });

  const eventData = (overrides = {}) => ({
    title: "Evento funcional " + suffix,
    description: "Evento de prueba automatizada",
    category,
    date: new Date(Date.now() + 86400000 * 30),
    location: "Buenos Aires",
    capacity: 10,
    price: 500,
    ...overrides
  });

  const createCart = async (products = []) => {
    const cart = await Cart.create({ products });
    cartIds.push(cart._id);
    return cart;
  };

  const createEvent = async (overrides = {}) =>
    Event.create(eventData({
      organizer: organizer._id,
      status: EVENT_STATUS.PUBLISHED,
      ...overrides
    }));

  const createTicket = async (event, user = owner) =>
    Ticket.create({
      event: event._id,
      user: user._id,
      quantity: 2,
      status: TICKET_STATUS.CONFIRMED,
      reservationCode: objectId().toString()
    });

  const createUser = async (name, role) => {
    const user = await User.create({
      first_name: name,
      last_name: "Testing",
      email: name + "-" + suffix + "@example.com",
      password: "testing-only-not-for-login",
      role
    });

    userIds.push(user._id);
    return user;
  };

  before(async () => {
    assertTestDatabase();

    product = await Product.create(productData());

    secondProduct = await Product.create(productData({
      name: "Segundo producto " + suffix,
      price: 2500
    }));

    organizer = await createUser("organizer", ROLES.ORGANIZER);
    otherOrganizer = await createUser("otherorganizer", ROLES.ORGANIZER);
    admin = await createUser("admin", ROLES.ADMIN);
    owner = await createUser("owner", ROLES.USER);
    otherUser = await createUser("otheruser", ROLES.USER);
  });

  after(async () => {
    assertTestDatabase();

    const events = await Event.find({ category }).select("_id");

    await Ticket.deleteMany({
      event: { $in: events.map(event => event._id) }
    });

    await Event.deleteMany({ category });
    await Cart.deleteMany({ _id: { $in: cartIds } });
    await Product.deleteMany({ category });
    await User.deleteMany({ _id: { $in: userIds } });
  });

  describe("Productos - operaciones individuales", () => {

    it("Crea un producto mediante HTTP y lo persiste", async () => {
      const response = await api.post("/api/products")
        .send(productData()).expect(201);

      const saved = await Product.findById(response.body.payload._id);

      assert.ok(saved);
      assert.equal(saved.price, 1500);
      assert.equal(saved.category, category);
    });

    it("Consulta un producto individual", async () => {
      const response = await api
        .get("/api/products/" + product._id)
        .expect(200);

      assert.equal(
        response.body.payload._id,
        product._id.toString()
      );
    });

    it("Rechaza la consulta de un producto inexistente", async () => {
      const response = await api
        .get("/api/products/" + objectId())
        .expect(404);

      assert.equal(response.body.code, "PRODUCT_NOT_FOUND");
    });

    it("Elimina un producto de MongoDB mediante HTTP", async () => {
      const created = await Product.create(productData());

      await api.delete("/api/products/" + created._id)
        .expect(200);

      assert.equal(await Product.findById(created._id), null);
    });

    it("Rechaza eliminar un producto inexistente", async () => {
      const response = await api
        .delete("/api/products/" + objectId())
        .expect(404);

      assert.equal(response.body.code, "PRODUCT_NOT_FOUND");
    });
  });

  describe("Carritos - operaciones de escritura", () => {

    it("Crea un carrito vacio mediante HTTP", async () => {
      const response = await api.post("/api/carts")
        .expect(201);

      const id = response.body.payload._id;
      cartIds.push(id);

      const saved = await Cart.findById(id);

      assert.ok(saved);
      assert.equal(saved.products.length, 0);
    });

    it("Agrega un producto al carrito", async () => {
      const cart = await createCart();

      await api.post(
        `/api/carts/${cart._id}/products/${product._id}`
      ).expect(200);

      const saved = await Cart.findById(cart._id);

      assert.equal(saved.products.length, 1);
      assert.equal(saved.products[0].quantity, 1);
      assert.equal(
        saved.products[0].product.toString(),
        product._id.toString()
      );
    });

    it("Incrementa la cantidad sin duplicar el producto", async () => {
      const cart = await createCart([
        { product: product._id, quantity: 1 }
      ]);

      await api.post(
        `/api/carts/${cart._id}/products/${product._id}`
      ).expect(200);

      const saved = await Cart.findById(cart._id);

      assert.equal(saved.products.length, 1);
      assert.equal(saved.products[0].quantity, 2);
    });

    it("Reemplaza los productos del carrito", async () => {
      const cart = await createCart([
        { product: product._id, quantity: 1 }
      ]);

      await api.put("/api/carts/" + cart._id)
        .send({
          products: [
            { product: secondProduct._id, quantity: 3 }
          ]
        }).expect(200);

      const saved = await Cart.findById(cart._id);

      assert.equal(saved.products.length, 1);
      assert.equal(saved.products[0].quantity, 3);
      assert.equal(
        saved.products[0].product.toString(),
        secondProduct._id.toString()
      );
    });

    it("Actualiza la cantidad de un producto", async () => {
      const cart = await createCart([
        { product: product._id, quantity: 1 }
      ]);

      await api.put(
        `/api/carts/${cart._id}/products/${product._id}`
      ).send({ quantity: 5 }).expect(200);

      const saved = await Cart.findById(cart._id);

      assert.equal(saved.products[0].quantity, 5);
    });

    it("Rechaza cantidades invalidas sin modificar el carrito", async () => {
      const cart = await createCart([
        { product: product._id, quantity: 2 }
      ]);

      for (const quantity of [0, -1, 1.5, "3", null]) {
        const response = await api.put(
          `/api/carts/${cart._id}/products/${product._id}`
        ).send({ quantity }).expect(400);

        assert.equal(response.body.code, "VALIDATION_ERROR");
      }

      const saved = await Cart.findById(cart._id);

      assert.equal(saved.products[0].quantity, 2);
    });

    it("Elimina solamente el producto solicitado", async () => {
      const cart = await createCart([
        { product: product._id, quantity: 1 },
        { product: secondProduct._id, quantity: 2 }
      ]);

      await api.delete(
        `/api/carts/${cart._id}/products/${product._id}`
      ).expect(200);

      const saved = await Cart.findById(cart._id);

      assert.equal(saved.products.length, 1);
      assert.equal(
        saved.products[0].product.toString(),
        secondProduct._id.toString()
      );
    });

    it("Vacia el carrito sin eliminar el documento", async () => {
      const cart = await createCart([
        { product: product._id, quantity: 2 }
      ]);

      await api.delete("/api/carts/" + cart._id)
        .expect(200);

      const saved = await Cart.findById(cart._id);

      assert.ok(saved);
      assert.equal(saved.products.length, 0);
    });

    it("Rechaza actualizar un carrito con productos no validos", async () => {
      const cart = await createCart();

      const response = await api.put("/api/carts/" + cart._id)
        .send({ products: "invalid" }).expect(400);

      assert.equal(response.body.code, "VALIDATION_ERROR");
    });

    it("Rechaza agregar productos a un carrito inexistente", async () => {
      const response = await api.post(
        `/api/carts/${objectId()}/products/${product._id}`
      ).expect(404);

      assert.equal(response.body.code, "CART_NOT_FOUND");
    });
  });

  describe("Eventos - operaciones y permisos", () => {

    it("Permite crear eventos al organizador autenticado", async () => {
      const response = await api.post("/api/events")
        .set("Cookie", cookie(organizer))
        .send(eventData({
          organizer: otherOrganizer._id
        })).expect(201);

      const saved = await Event.findById(response.body.payload._id);

      assert.ok(saved);
      assert.equal(saved.status, EVENT_STATUS.DRAFT);
      assert.equal(
        saved.organizer.toString(),
        organizer._id.toString()
      );
    });

    it("Consulta un evento individual sin datos sensibles", async () => {
      const event = await createEvent();

      const response = await api.get("/api/events/" + event._id)
        .expect(200);

      assert.equal(response.body.payload.id, event._id.toString());
      assert.ok(!JSON.stringify(response.body).includes('"password":'));
    });

    it("Rechaza crear eventos sin autenticacion", async () => {
      await api.post("/api/events")
        .send(eventData()).expect(401);
    });

    it("Rechaza crear eventos con rol USER", async () => {
      await api.post("/api/events")
        .set("Cookie", cookie(owner))
        .send(eventData()).expect(403);
    });

    it("Rechaza crear eventos con fecha pasada", async () => {
      const response = await api.post("/api/events")
        .set("Cookie", cookie(organizer))
        .send(eventData({
          date: new Date(Date.now() - 86400000)
        })).expect(400);

      assert.equal(response.body.code, "EVENT_DATE_PASSED");
    });

    it("Permite modificar un evento a su organizador", async () => {
      const event = await createEvent();

      await api.put("/api/events/" + event._id)
        .set("Cookie", cookie(organizer))
        .send({ price: 900 }).expect(200);

      const saved = await Event.findById(event._id);

      assert.equal(saved.price, 900);
    });

    it("Impide modificar eventos de otro organizador", async () => {
      const event = await createEvent();

      await api.put("/api/events/" + event._id)
        .set("Cookie", cookie(otherOrganizer))
        .send({ price: 900 }).expect(403);

      const saved = await Event.findById(event._id);

      assert.equal(saved.price, 500);
    });

    it("Permite publicar un evento en estado draft", async () => {
      const event = await createEvent({
        status: EVENT_STATUS.DRAFT
      });

      await api.patch(`/api/events/${event._id}/status`)
        .set("Cookie", cookie(organizer))
        .send({ status: EVENT_STATUS.PUBLISHED })
        .expect(200);

      const saved = await Event.findById(event._id);

      assert.equal(saved.status, EVENT_STATUS.PUBLISHED);
    });

    it("Permite al administrador modificar eventos", async () => {
      const event = await createEvent();

      await api.put("/api/events/" + event._id)
        .set("Cookie", cookie(admin))
        .send({ price: 1200 }).expect(200);

      const saved = await Event.findById(event._id);

      assert.equal(saved.price, 1200);
    });
  });

  describe("Tickets - reserva y cancelacion", () => {

    it("Crea una reserva valida y registra los cupos ocupados", async () => {
      const event = await createEvent();

      const response = await api.post(
        `/api/events/${event._id}/tickets`
      ).set("Cookie", cookie(owner))
        .send({ quantity: 2 }).expect(201);

      const saved = await Ticket.findOne({
        event: event._id,
        user: owner._id
      });

      assert.ok(saved);
      assert.equal(saved.quantity, 2);
      assert.equal(saved.status, TICKET_STATUS.CONFIRMED);
      assert.ok(saved.reservationCode);
      assert.equal(response.body.payload.id, saved._id.toString());

      assert.equal(
        await ticketsRepository.getOccupiedSeatsByEvent(
          event._id.toString()
        ),
        2
      );
    });

    it("Rechaza reservar tickets sin autenticacion", async () => {
      const event = await createEvent();

      await api.post(`/api/events/${event._id}/tickets`)
        .send({ quantity: 1 }).expect(401);
    });

    it("Permite cancelar una reserva propia y libera cupos", async () => {
      const event = await createEvent();
      const ticket = await createTicket(event);

      await api.patch(`/api/tickets/${ticket._id}/cancel`)
        .set("Cookie", cookie(owner))
        .expect(200);

      const saved = await Ticket.findById(ticket._id);

      assert.equal(saved.status, TICKET_STATUS.CANCELLED);
      assert.ok(saved.cancelledAt instanceof Date);

      assert.equal(
        await ticketsRepository.getOccupiedSeatsByEvent(
          event._id.toString()
        ),
        0
      );
    });

    it("Impide cancelar una reserva de otro usuario", async () => {
      const event = await createEvent();
      const ticket = await createTicket(event);

      const response = await api.patch(
        `/api/tickets/${ticket._id}/cancel`
      ).set("Cookie", cookie(otherUser))
        .expect(403);

      assert.equal(response.body.code, "TICKET_FORBIDDEN");

      const saved = await Ticket.findById(ticket._id);

      assert.equal(saved.status, TICKET_STATUS.CONFIRMED);
    });

    it("Permite cancelar una reserva al administrador", async () => {
      const event = await createEvent();
      const ticket = await createTicket(event);

      await api.patch(`/api/tickets/${ticket._id}/cancel`)
        .set("Cookie", cookie(admin))
        .expect(200);

      const saved = await Ticket.findById(ticket._id);

      assert.equal(saved.status, TICKET_STATUS.CANCELLED);
    });

    it("Rechaza cancelar dos veces la misma reserva", async () => {
      const event = await createEvent();
      const ticket = await createTicket(event);

      await api.patch(`/api/tickets/${ticket._id}/cancel`)
        .set("Cookie", cookie(owner))
        .expect(200);

      const response = await api.patch(
        `/api/tickets/${ticket._id}/cancel`
      ).set("Cookie", cookie(owner))
        .expect(409);

      assert.equal(
        response.body.code,
        "TICKET_ALREADY_CANCELLED"
      );
    });
  });
});
