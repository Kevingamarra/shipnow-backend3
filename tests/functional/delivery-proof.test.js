import { describe, it, before, after, beforeEach } from "mocha";
import { expect } from "chai";
import request from "supertest";
import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";

import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";

import { generateToken } from "../../src/utils/jwt.js";
import { generateTrackingCode } from "../../src/utils/trackingCode.js";
import { UPLOADS_ROOT } from "../../src/config/uploads.config.js";
import { assertTestDatabase } from "../helpers/testDatabase.js";
import { createTrackingEvent } from "../../src/utils/trackingValidation.js";

import deliveriesRepository from "../../src/repositories/deliveries.repository.js";

describe("Delivery proof - carga de comprobantes", function () {
  let admin;
  let driver;
  let otherDriver;
  let customer;
  let order;
  let deliveryId;

  const users = [];
  const deliveries = [];
  const folder = path.join(UPLOADS_ROOT, "deliveries");

  const pdf = Buffer.from("%PDF-1.4\n%%EOF\n");

  const png = Buffer.from([
    0x89, 0x50, 0x4e, 0x47,
    0x0d, 0x0a, 0x1a, 0x0a
  ]);

  const jpeg = Buffer.from([
    0xff, 0xd8, 0xff, 0xd9
  ]);

  function cookie(user) {
    return "currentUser=" + generateToken(user);
  }

  function upload(
    user = admin,
    id = deliveryId,
    buffer = pdf,
    type = "application/pdf",
    filename = "proof.pdf"
  ) {
    let operation = request(app)
      .post(`/api/deliveries/${id}/proof`);

    if (user) {
      operation = operation.set("Cookie", cookie(user));
    }

    return operation.attach("file", buffer, {
      filename,
      contentType: type
    });
  }

  async function stored() {
    return Delivery.findById(deliveryId).lean();
  }

  async function files() {
    try {
      return (await fs.readdir(folder)).sort();
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw error;
    }
  }

  async function reject(operation, status, code) {
    const beforeFiles = await files();
    const beforeDelivery = await stored();

    const response = await operation;

    expect(response.status).to.equal(status);
    expect(response.body.status).to.equal("error");

    if (code) {
      expect(response.body.code).to.equal(code);
    }

    expect(await files()).to.deep.equal(beforeFiles);
    expect(await stored()).to.deep.equal(beforeDelivery);
  }

  before(async function () {
    assertTestDatabase();

    async function createUser(role) {
      const user = await User.create({
        first_name: "Proof",
        last_name: "Test",
        email: `${new mongoose.Types.ObjectId()}@example.test`,
        password: "test-password",
        role
      });

      users.push(user._id);
      return user;
    }

    admin = await createUser("ADMIN");
    driver = await createUser("DRIVER");
    otherDriver = await createUser("DRIVER");
    customer = await createUser("USER");

    order = await Order.create({
      user: customer._id,
      products: [],
      status: "PENDING",
      total: 1000
    });
  });

  beforeEach(async function () {
    assertTestDatabase();

    const createdAt = new Date();

    const statuses = [
      "PENDING",
      "CONFIRMED",
      "PREPARING",
      "IN_TRANSIT",
      "OUT_FOR_DELIVERY"
    ];

    const delivery = await Delivery.create({
      order: order._id,
      driver: driver._id,
      status: "OUT_FOR_DELIVERY",
      trackingCode: generateTrackingCode(),
      createdAt,
      shippedAt: createdAt,
      proofs: [],
      trackingHistory: statuses.map((status, index) =>
        createTrackingEvent({
          previousStatus: index ? statuses[index - 1] : null,
          status,
          occurredAt: createdAt,
          changedBy: String(admin._id)
        })
      )
    });

    deliveryId = String(delivery._id);
    deliveries.push(delivery._id);
  });

  after(async function () {
    assertTestDatabase();

    const documents = await Delivery.find({
      _id: { $in: deliveries }
    }).lean();

    for (const document of documents) {
      for (const proof of document.proofs ?? []) {
        if (
          typeof proof.filename === "string" &&
          path.basename(proof.filename) === proof.filename
        ) {
          await fs.rm(
            path.join(folder, proof.filename),
            { force: true }
          );
        }
      }
    }

    await Delivery.deleteMany({
      _id: { $in: deliveries }
    });

    if (order) {
      await Order.deleteOne({ _id: order._id });
    }

    await User.deleteMany({
      _id: { $in: users }
    });
  });

  it("ADMIN carga PDF y persiste metadatos", async function () {
    const before = await stored();
    const response = await upload();

    expect(response.status).to.equal(201);
    expect(response.body.status).to.equal("success");

    const after = await stored();

    expect(after.proofs).to.have.lengthOf(1);
    expect(after.__v).to.equal(before.__v + 1);
    expect(after.trackingHistory).to.deep.equal(
      before.trackingHistory
    );

    const proof = after.proofs[0];

    expect(proof.documentType).to.equal("DELIVERY_PROOF");
    expect(proof.mimeType).to.equal("application/pdf");
    expect(proof.size).to.equal(pdf.length);
    expect(proof.path).to.equal(
      "deliveries/" + proof.filename
    );

    expect(await fs.readFile(
      path.join(folder, proof.filename)
    )).to.deep.equal(pdf);

    expect(response.body.payload.totalProofs).to.equal(1);
  });

  it("DRIVER asignado carga PNG", async function () {
    const response = await upload(
      driver,
      deliveryId,
      png,
      "image/png",
      "proof.png"
    );

    expect(response.status).to.equal(201);
    expect((await stored()).proofs).to.have.lengthOf(1);
  });

  it("Acepta firma JPEG", async function () {
    const response = await upload(
      admin,
      deliveryId,
      jpeg,
      "image/jpeg",
      "proof.jpg"
    );

    expect(response.status).to.equal(201);
  });

  it("Rechaza usuario no autenticado", async function () {
    await reject(upload(null), 401);
  });

  it("Rechaza rol USER", async function () {
    await reject(upload(customer), 403);
  });

  it("Rechaza repartidor ajeno", async function () {
    await reject(upload(otherDriver), 404);
  });

  it("Rechaza ID invalido", async function () {
    await reject(upload(admin, "invalid"), 400);
  });

  it("Rechaza envio inexistente", async function () {
    await reject(
      upload(admin, String(new mongoose.Types.ObjectId())),
      404
    );
  });

  it("Rechaza MIME no permitido", async function () {
    await reject(
      upload(admin, deliveryId, pdf, "text/plain", "proof.txt"),
      400,
      "INVALID_FILE_TYPE"
    );
  });

  it("Rechaza firma binaria falsa y limpia archivo", async function () {
    await reject(
      upload(admin, deliveryId, Buffer.from("not a pdf")),
      400,
      "INVALID_FILE_TYPE"
    );
  });

  it("Rechaza archivo superior a 5 MiB", async function () {
    const oversized = Buffer.alloc(5 * 1024 * 1024 + 1);
    pdf.copy(oversized);

    await reject(
      upload(admin, deliveryId, oversized),
      413,
      "FILE_TOO_LARGE"
    );
  });

  it("Rechaza campo adicional", async function () {
    await reject(
      request(app)
        .post(`/api/deliveries/${deliveryId}/proof`)
        .set("Cookie", cookie(admin))
        .field("status", "DELIVERED")
        .attach("file", pdf, {
          filename: "proof.pdf",
          contentType: "application/pdf"
        }),
      400,
      "INVALID_FILE_FIELD"
    );
  });

  it("Rechaza solicitud sin archivo", async function () {
    await reject(
      request(app)
        .post(`/api/deliveries/${deliveryId}/proof`)
        .set("Cookie", cookie(admin))
        .send({}),
      400,
      "FILE_REQUIRED"
    );
  });

  for (const status of [
    "PENDING",
    "CONFIRMED",
    "PREPARING",
    "IN_TRANSIT",
    "CANCELLED"
  ]) {
    it("Rechaza estado " + status, async function () {
      await Delivery.collection.updateOne(
        { _id: new mongoose.Types.ObjectId(deliveryId) },
        { $set: { status } }
      );

      await reject(upload(), 409, "RESOURCE_CONFLICT");
    });
  }

  for (const status of ["DELIVERED", "FAILED"]) {
    it("Permite comprobante en " + status, async function () {
      const transition = await request(app)
        .patch(`/api/deliveries/${deliveryId}/status`)
        .set("Cookie", cookie(admin))
        .send({ status });

      expect(transition.status).to.equal(200);

      const response = await upload(driver);

      expect(response.status).to.equal(201);
      expect((await stored()).status).to.equal(status);
    });
  }

  it("Limpia archivo ante fallo de persistencia", async function () {
    const original = deliveriesRepository.addProof;

    try {
      deliveriesRepository.addProof = async () => {
        throw new Error("PRIVATE_PROOF_ERROR");
      };

      await reject(upload(), 500, "INTERNAL_ERROR");
    } finally {
      deliveriesRepository.addProof = original;
    }
  });

  it("Limpia archivo ante conflicto de version", async function () {
    const original = deliveriesRepository.addProof;

    try {
      deliveriesRepository.addProof = async () => null;

      await reject(upload(), 409, "RESOURCE_CONFLICT");
    } finally {
      deliveriesRepository.addProof = original;
    }
  });

  it("Rechaza permisos revocados", async function () {
    const oldCookie = cookie(driver);

    try {
      await User.updateOne(
        { _id: driver._id },
        { $set: { role: "USER" } }
      );

      await reject(
        request(app)
          .post(`/api/deliveries/${deliveryId}/proof`)
          .set("Cookie", oldCookie)
          .attach("file", pdf, {
            filename: "proof.pdf",
            contentType: "application/pdf"
          }),
        403,
        "FORBIDDEN"
      );
    } finally {
      await User.updateOne(
        { _id: driver._id },
        { $set: { role: "DRIVER" } }
      );
    }
  });
});
