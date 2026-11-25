import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import request from "supertest";

import app from "../../src/app.js";
import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Product from "../../src/models/Product.js";
import { generateToken } from "../../src/utils/jwt.js";

import {
  UPLOADS_ROOT,
  ensureUploadDirectory
} from "../../src/config/uploads.config.js";

import { assertTestDatabase } from "../helpers/testDatabase.js";

const api = request(app);
const MAX_SIZE = 5 * 1024 * 1024;

const pdf = Buffer.from(
  "%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"
);

const formats = [
  {
    name: "JPEG",
    filename: "document.jpg",
    mime: "image/jpeg",
    buffer: Buffer.from([
      0xff, 0xd8, 0xff, 0xe0,
      0x00, 0x10, 0xff, 0xd9
    ])
  },
  {
    name: "PNG",
    filename: "document.png",
    mime: "image/png",
    buffer: Buffer.from(
      "89504e470d0a1a0a00000000",
      "hex"
    )
  }
];

describe("Modulo 8 - Almacenamiento avanzado", function () {

  this.timeout(30000);

  let admin;
  let user;
  let product;
  let order;
  let adminCookie;
  let userCookie;

  const createdFiles = [];

  const snapshot = async () => ({
    users: (
      await fs.readdir(
        path.join(UPLOADS_ROOT, "users")
      )
    ).sort(),
    orders: (
      await fs.readdir(
        path.join(UPLOADS_ROOT, "orders")
      )
    ).sort()
  });

  const uploadDocument = (
    buffer,
    filename,
    mime,
    id = user._id,
    cookie = adminCookie
  ) => {
    const req = api.post(
      "/api/users/" + id + "/documents"
    );

    if (cookie) {
      req.set("Cookie", cookie);
    }

    return req
      .field("documentType", "DNI")
      .attach("file", buffer, {
        filename,
        contentType: mime
      });
  };

  const uploadProof = (
    buffer,
    filename,
    mime,
    id = order._id
  ) => api
    .post("/api/orders/" + id + "/proof")
    .attach("file", buffer, {
      filename,
      contentType: mime
    });

  const verifyFile = async (
    metadata,
    folder,
    buffer,
    mime
  ) => {
    assert.ok(metadata);
    assert.equal(metadata.mimeType, mime);
    assert.equal(metadata.size, buffer.length);

    assert.equal(
      metadata.path,
      folder + "/" + metadata.filename
    );

    assert.equal(
      path.isAbsolute(metadata.path),
      false
    );

    const absolute = path.resolve(
      UPLOADS_ROOT,
      metadata.path
    );

    createdFiles.push(absolute);

    const content = await fs.readFile(absolute);

    assert.deepEqual(content, buffer);
  };

  const sizedPdf = size => {
    const buffer = Buffer.alloc(size, 32);
    pdf.copy(buffer);
    return buffer;
  };

  before(async function () {
    assertTestDatabase();

    const suffix =
      new mongoose.Types.ObjectId().toString();

    admin = await User.create({
      first_name: "Admin",
      last_name: "Storage",
      email: "storage-admin-" + suffix + "@example.com",
      password: "testing-only",
      role: "ADMIN"
    });

    user = await User.create({
      first_name: "User",
      last_name: "Storage",
      email: "storage-user-" + suffix + "@example.com",
      password: "testing-only",
      role: "USER"
    });

    product = await Product.create({
      name: "Storage test",
      price: 100,
      category: "testing",
      subcat: "storage"
    });

    order = await Order.create({
      user: user._id,
      products: [{
        product: product._id,
        quantity: 1
      }],
      total: 100
    });

    adminCookie =
      "currentUser=" + generateToken(admin);

    userCookie =
      "currentUser=" + generateToken(user);
  });

  after(async function () {
    assertTestDatabase();

    for (const file of createdFiles) {
      await fs.rm(file, { force: true });
    }

    if (order) {
      await Order.deleteOne({ _id: order._id });
    }

    if (product) {
      await Product.deleteOne({ _id: product._id });
    }

    const ids = [
      admin?._id,
      user?._id
    ].filter(Boolean);

    if (ids.length) {
      await User.deleteMany({
        _id: { $in: ids }
      });
    }
  });

  for (const format of formats) {

    it(
      "Acepta firma " + format.name +
      " en documentos de usuarios",
      async function () {

        const response = await uploadDocument(
          format.buffer,
          format.filename,
          format.mime
        );

        assert.equal(response.status, 201);

        const saved = await User.findById(user._id);

        await verifyFile(
          saved.documents.at(-1),
          "users",
          format.buffer,
          format.mime
        );
      }
    );

    it(
      "Acepta firma " + format.name +
      " en comprobantes de pedidos",
      async function () {

        const response = await uploadProof(
          format.buffer,
          format.filename,
          format.mime
        );

        assert.equal(response.status, 201);

        const saved = await Order.findById(order._id);

        await verifyFile(
          saved.proofs.at(-1),
          "orders",
          format.buffer,
          format.mime
        );
      }
    );

    it(
      "Rechaza firma " + format.name +
      " incorrecta sin archivos residuales",
      async function () {

        const previous = await snapshot();

        const response = await uploadDocument(
          pdf,
          format.filename,
          format.mime
        );

        assert.equal(response.status, 400);

        assert.equal(
          response.body.code,
          "INVALID_FILE_TYPE"
        );

        assert.deepEqual(
          await snapshot(),
          previous
        );
      }
    );
  }

  it(
    "Acepta un archivo de 5 MiB menos un byte",
    async function () {

      const buffer = sizedPdf(MAX_SIZE - 1);

      const response = await uploadProof(
        buffer,
        "below-limit.pdf",
        "application/pdf"
      );

      assert.equal(response.status, 201);

      const saved = await Order.findById(order._id);

      await verifyFile(
        saved.proofs.at(-1),
        "orders",
        buffer,
        "application/pdf"
      );
    }
  );

  it(
    "Acepta exactamente 5 MiB",
    async function () {

      const previous = await snapshot();
      const buffer = sizedPdf(MAX_SIZE);

      const response = await uploadProof(
        buffer,
        "exact-limit.pdf",
        "application/pdf"
      );

      assert.equal(response.status, 201);

      const saved = await Order.findById(order._id);

      await verifyFile(
        saved.proofs.at(-1),
        "orders",
        buffer,
        "application/pdf"
      );

      console.log("    LIMITE EXACTO: HTTP 201");
    }
  );

  it(
    "Rechaza 5 MiB mas un byte sin residuos",
    async function () {

      const previous = await snapshot();

      const response = await uploadProof(
        sizedPdf(MAX_SIZE + 1),
        "above-limit.pdf",
        "application/pdf"
      );

      assert.equal(response.status, 413);

      assert.equal(
        response.body.code,
        "FILE_TOO_LARGE"
      );

      assert.deepEqual(
        await snapshot(),
        previous
      );
    }
  );

  it(
    "No deja archivos de usuarios inexistentes",
    async function () {

      const previous = await snapshot();

      const response = await uploadDocument(
        pdf,
        "missing-user.pdf",
        "application/pdf",
        new mongoose.Types.ObjectId()
      );

      assert.equal(response.status, 404);

      assert.deepEqual(
        await snapshot(),
        previous
      );
    }
  );

  it(
    "No deja archivos de pedidos inexistentes",
    async function () {

      const previous = await snapshot();

      const response = await uploadProof(
        pdf,
        "missing-order.pdf",
        "application/pdf",
        new mongoose.Types.ObjectId()
      );

      assert.equal(response.status, 404);

      assert.deepEqual(
        await snapshot(),
        previous
      );
    }
  );

  it(
    "No almacena documentos sin autenticacion",
    async function () {

      const previous = await snapshot();

      const response = await uploadDocument(
        pdf,
        "unauthenticated.pdf",
        "application/pdf",
        user._id,
        null
      );

      assert.equal(response.status, 401);

      assert.deepEqual(
        await snapshot(),
        previous
      );
    }
  );

  it(
    "No almacena documentos sin permisos",
    async function () {

      const previous = await snapshot();

      const response = await uploadDocument(
        pdf,
        "forbidden.pdf",
        "application/pdf",
        user._id,
        userCookie
      );

      assert.equal(response.status, 403);

      assert.deepEqual(
        await snapshot(),
        previous
      );
    }
  );

  it(
    "Rechaza directorios fuera del almacenamiento",
    async function () {

      const previous = await snapshot();

      for (const folder of [
        "../outside",
        "../../outside",
        "unknown",
        "/tmp"
      ]) {
        await assert.rejects(
          async () => ensureUploadDirectory(folder)
        );
      }

      assert.deepEqual(
        await snapshot(),
        previous
      );
    }
  );

  it(
    "Inicializa directorios de forma repetible",
    async function () {

      const previous = await snapshot();

      for (const folder of ["users", "orders"]) {

        const expected = path.join(
          UPLOADS_ROOT,
          folder
        );

        const first =
          await ensureUploadDirectory(folder);

        const second =
          await ensureUploadDirectory(folder);

        assert.equal(first, expected);
        assert.equal(second, expected);

        const stats = await fs.lstat(expected);

        assert.ok(stats.isDirectory());
        assert.ok(!stats.isSymbolicLink());

        await fs.access(expected, 7);
      }

      assert.deepEqual(
        await snapshot(),
        previous
      );
    }
  );
});
