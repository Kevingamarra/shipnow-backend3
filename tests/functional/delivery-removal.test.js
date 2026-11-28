import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";
import { generateToken } from "../../src/utils/jwt.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";

import assert from "node:assert/strict";
import request from "supertest";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { expect } from "chai";

import {
  ROLES,
  DELIVERY_STATUS as S,
  ORDER_STATUS
} from "../../src/constants/index.js";

import repository from
  "../../src/repositories/deliveries.repository.js";

describe("Delivery cancellation and removal", function () {
  let admin;
  let customer;
  let driver;
  let organizer;
  let revoked;
  let removed;
  let revokedCookie;
  let removedCookie;
  let order;
  let deliveryId;

  const userIds = [];
  const deliveryIds = [];

  const prefix =
    "removal-" + new mongoose.Types.ObjectId();

  function cookie(user) {
    return "currentUser=" + generateToken(user);
  }

  async function createUser(name, role) {
    assertTestDatabase();

    const user = await User.create({
      first_name: name,
      last_name: "Removal Test",
      email: prefix + "-" + name + "@example.com",
      password: "TestPassword123!",
      role
    });

    userIds.push(user._id);

    return user;
  }

  function endpoint(id = deliveryId) {
    return "/api/deliveries/" + id;
  }

  function cancel(body = {}, auth = cookie(admin), id = deliveryId) {
    let req = request(app)
      .patch(endpoint(id) + "/cancel")
      .send(body);

    if (auth !== null) {
      req = req.set("Cookie", auth);
    }

    return req;
  }

  function remove(auth = cookie(admin), id = deliveryId) {
    let req = request(app)
      .delete(endpoint(id));

    if (auth !== null) {
      req = req.set("Cookie", auth);
    }

    return req;
  }

  async function stored() {
    assertTestDatabase();

    return Delivery.findById(deliveryId).lean();
  }

  async function rawUpdate(update) {
    assertTestDatabase();

    await Delivery.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(deliveryId) },
      update
    );
  }

  async function reject(operation, status, code) {
    const before = await stored();

    const response = await operation;

    expect(response.status).to.equal(status);
    expect(response.body.status).to.equal("error");

    if (code) {
      expect(response.body.code).to.equal(code);
    }

    assert.deepEqual(await stored(), before);

    return response;
  }

  async function move(status) {
    const response = await request(app)
      .patch(endpoint() + "/status")
      .set("Cookie", cookie(admin))
      .send({ status });

    expect(response.status).to.equal(200);

    return response;
  }

  async function reach(status) {
    if (status === S.PENDING) return;

    if (status === S.CANCELLED) {
      await move(S.CANCELLED);
      return;
    }

    const path = [
      S.CONFIRMED,
      S.PREPARING,
      S.IN_TRANSIT,
      S.OUT_FOR_DELIVERY,
      status === S.FAILED
        ? S.FAILED
        : S.DELIVERED
    ];

    for (const next of path) {
      await move(next);

      if (next === status) return;
    }

    throw new Error("Estado no alcanzado");
  }

  before(async function () {
    assertTestDatabase();

    admin = await createUser("admin", ROLES.ADMIN);
    customer = await createUser("customer", ROLES.USER);
    driver = await createUser("driver", ROLES.DRIVER);
    organizer = await createUser("organizer", ROLES.ORGANIZER);
    revoked = await createUser("revoked", ROLES.ADMIN);
    removed = await createUser("removed", ROLES.ADMIN);

    revokedCookie = cookie(revoked);
    removedCookie = cookie(removed);

    await User.updateOne(
      { _id: revoked._id },
      { $set: { role: ROLES.USER } }
    );

    await User.deleteOne({
      _id: removed._id
    });

    order = await Order.create({
      user: customer._id,
      products: [],
      status: ORDER_STATUS.PENDING,
      total: 1000
    });
  });

  beforeEach(async function () {
    assertTestDatabase();

    const response = await request(app)
      .post("/api/deliveries")
      .set("Cookie", cookie(admin))
      .send({
        order: String(order._id),
        driver: String(driver._id)
      });

    expect(response.status).to.equal(201);

    deliveryId = String(response.body.payload._id);

    deliveryIds.push(deliveryId);
  });

  after(async function () {
    assertTestDatabase();

    await Delivery.deleteMany({
      $or: [
        { _id: { $in: deliveryIds } },
        ...(order ? [{ order: order._id }] : [])
      ]
    });

    if (order) {
      await Order.deleteOne({
        _id: order._id
      });
    }

    await User.deleteMany({
      _id: { $in: userIds }
    });
  });

  // GRUPO 1: CONTRATOS Y PERSISTENCIA (8)

  it("Cancela con HTTP 200", async function () {
    const response = await cancel();

    expect(response.status).to.equal(200);
    expect(response.body.status).to.equal("success");
    expect(response.body.payload.status).to.equal(S.CANCELLED);
  });

  it("Cancelacion conserva documento e historial", async function () {
    const before = await stored();

    await cancel().expect(200);

    const after = await stored();

    expect(after.status).to.equal(S.CANCELLED);
    expect(after.trackingHistory).to.have.length(2);

    assert.deepEqual(
      after.trackingHistory[0],
      before.trackingHistory[0]
    );
  });

  it("Cancelacion registra actor y fecha", async function () {
    await cancel().expect(200);

    const current = await stored();
    const last = current.trackingHistory.at(-1);

    expect(String(last.changedBy)).to.equal(String(admin._id));
    expect(last.previousStatus).to.equal(S.PENDING);
    expect(last.status).to.equal(S.CANCELLED);

    assert.equal(
      current.cancelledAt.getTime(),
      last.occurredAt.getTime()
    );
  });

  it("Cancelacion normaliza notas y ubicacion", async function () {
    await cancel({
      notes: "  Cancelado por administrador  ",
      location: "  Deposito  "
    }).expect(200);

    const current = await stored();
    const last = current.trackingHistory.at(-1);

    expect(last.notes).to.equal("Cancelado por administrador");
    expect(last.location).to.equal("Deposito");
  });

  it("Cancelacion incrementa version", async function () {
    const before = await stored();

    await cancel().expect(200);

    const after = await stored();

    expect(after.__v).to.equal(before.__v + 1);
  });

  it("Cancelacion no expone campos privados", async function () {
    const response = await cancel().expect(200);

    for (const field of [
      "__v",
      "proofs",
      "trackingHistory"
    ]) {
      expect(response.body.payload)
        .not.to.have.property(field);
    }
  });

  it("Eliminacion devuelve HTTP 204 sin contenido", async function () {
    const response = await remove().expect(204);

    expect(response.text).to.equal("");
    assert.deepEqual(response.body, {});
    assert.equal(await stored(), null);
  });

  it("Eliminacion conserva orden y usuarios", async function () {
    await remove().expect(204);

    assert(await Order.exists({ _id: order._id }));
    assert(await User.exists({ _id: customer._id }));
    assert(await User.exists({ _id: driver._id }));
    assert(await User.exists({ _id: admin._id }));
  });

  // GRUPO 2: AUTENTICACION Y AUTORIZACION (16)

  for (const [name, operation] of [
    ["Cancelacion", auth => cancel({}, auth)],
    ["Eliminacion", auth => remove(auth)]
  ]) {
    it(name + " requiere autenticacion", async function () {
      await reject(operation(null), 401);
    });

    it(name + " rechaza JWT invalido", async function () {
      await reject(
        operation("currentUser=invalid-token"),
        401
      );
    });

    it(name + " rechaza JWT expirado", async function () {
      const token = jwt.sign(
        {
          id: String(admin._id),
          email: admin.email,
          role: ROLES.ADMIN
        },
        process.env.JWT_SECRET,
        { expiresIn: -10 }
      );

      await reject(
        operation("currentUser=" + token),
        401
      );
    });

    for (const role of [
      ROLES.USER,
      ROLES.DRIVER,
      ROLES.ORGANIZER
    ]) {
      it(name + " rechaza rol " + role, async function () {
        const user = {
          [ROLES.USER]: customer,
          [ROLES.DRIVER]: driver,
          [ROLES.ORGANIZER]: organizer
        }[role];

        await reject(
          operation(cookie(user)),
          403,
          "FORBIDDEN"
        );
      });
    }

    it(name + " rechaza permisos revocados", async function () {
      await reject(
        operation(revokedCookie),
        403,
        "FORBIDDEN"
      );
    });

    it(name + " rechaza usuario eliminado", async function () {
      await reject(
        operation(removedCookie),
        401,
        "UNAUTHORIZED"
      );
    });
  }

  // GRUPO 3: ESTADOS DE CANCELACION (8)

  for (const status of Object.values(S)) {
    it("Cancelacion desde " + status, async function () {
      await reach(status);

      const allowed = [
        S.PENDING,
        S.CONFIRMED,
        S.PREPARING,
        S.FAILED
      ].includes(status);

      if (allowed) {
        const before = await stored();

        await cancel().expect(200);

        const after = await stored();

        expect(after.status).to.equal(S.CANCELLED);

        expect(after.trackingHistory.length)
          .to.equal(before.trackingHistory.length + 1);

        assert.deepEqual(
          after.trackingHistory.slice(0, -1),
          before.trackingHistory
        );
      } else {
        await reject(
          cancel(),
          409,
          "RESOURCE_CONFLICT"
        );
      }
    });
  }

  // GRUPO 4: PROTECCION DE ELIMINACION (8)

  for (const status of Object.values(S)) {
    if (status === S.PENDING) continue;

    it("Eliminacion protege estado " + status, async function () {
      await reach(status);

      await reject(
        remove(),
        409,
        "RESOURCE_CONFLICT"
      );
    });
  }

  it("Eliminacion protege comprobantes existentes", async function () {
    await rawUpdate({
      $set: {
        proofs: [
          { path: "private-test-proof.pdf" }
        ]
      }
    });

    await reject(
      remove(),
      409,
      "RESOURCE_CONFLICT"
    );
  });

  // GRUPO 5: VALIDACIONES Y CONCURRENCIA (8)

  it("Cancelacion rechaza ID invalido", async function () {
    await reject(
      cancel({}, cookie(admin), "invalid"),
      400,
      "VALIDATION_ERROR"
    );
  });

  it("Eliminacion rechaza ID invalido", async function () {
    await reject(
      remove(cookie(admin), "invalid"),
      400,
      "VALIDATION_ERROR"
    );
  });

  it("Cancelacion rechaza envio inexistente", async function () {
    await reject(
      cancel(
        {},
        cookie(admin),
        String(new mongoose.Types.ObjectId())
      ),
      404,
      "RESOURCE_NOT_FOUND"
    );
  });

  it("Eliminacion rechaza envio inexistente", async function () {
    await reject(
      remove(
        cookie(admin),
        String(new mongoose.Types.ObjectId())
      ),
      404,
      "RESOURCE_NOT_FOUND"
    );
  });

  it("Cancelacion rechaza campos inyectados", async function () {
    await reject(
      cancel({ changedBy: String(customer._id) }),
      400,
      "VALIDATION_ERROR"
    );
  });

  it("Eliminacion protege historial antiguo", async function () {
    await rawUpdate({
      $unset: { trackingHistory: "" }
    });

    await reject(
      remove(),
      409,
      "RESOURCE_CONFLICT"
    );
  });

  it("Cancelacion y eliminacion concurrentes tienen un ganador", async function () {
    const original = repository.getById;

    let reads = 0;
    let release;

    const barrier = new Promise(resolve => {
      release = resolve;
    });

    try {
      repository.getById = async function (...args) {
        const result = await original.apply(this, args);

        if (String(args[0]) === deliveryId) {
          reads++;

          if (reads === 2) {
            release();
          }

          await barrier;
        }

        return result;
      };

      const responses = await Promise.all([
        cancel(),
        remove()
      ]);

      const successes = responses.filter(
        response => [200, 204].includes(response.status)
      );

      expect(reads).to.equal(2);
      expect(successes).to.have.length(1);

      expect(
        responses.filter(response => response.status === 409)
      ).to.have.length(1);

      const current = await stored();

      if (successes[0].status === 200) {
        expect(current.status).to.equal(S.CANCELLED);
        expect(current.trackingHistory).to.have.length(2);
      } else {
        assert.equal(current, null);
      }
    } finally {
      release();
      repository.getById = original;
    }
  });

  it("Error inesperado no expone informacion privada", async function () {
    const original = repository.deletePending;

    try {
      repository.deletePending = async () => {
        throw new Error("PRIVATE_REMOVAL_ERROR_MARKER");
      };

      const response = await reject(
        remove(),
        500,
        "INTERNAL_ERROR"
      );

      expect(response.text)
        .not.to.include("PRIVATE_REMOVAL_ERROR_MARKER");
    } finally {
      repository.deletePending = original;
    }
  });
});
