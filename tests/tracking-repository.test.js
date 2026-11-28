import {
  test,
  before,
  after
} from "node:test";

import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

import Delivery from "../src/models/Delivery.js";

import repository from
  "../src/repositories/deliveries.repository.js";

import {
  createTrackingEvent
} from "../src/utils/trackingValidation.js";

import {
  buildTrackingSummary,
  buildTrackingHistory
} from "../src/utils/trackingResponse.js";

import {
  ROLES,
  DELIVERY_STATUS as S
} from "../src/constants/index.js";

let replica;
let delivery;
let legacy;

const DB = "shipnow_tracking_repository_suite";
const CODE = "SN-ABCDEF1234567890";

const createdAt = new Date(
  "2026-01-01T12:00:00Z"
);

const confirmedAt = new Date(
  "2026-01-01T12:01:00Z"
);

const order = new mongoose.Types.ObjectId();
const driver = new mongoose.Types.ObjectId();
const actor = new mongoose.Types.ObjectId();

const summaryKeys = [
  "_id",
  "order",
  "driver",
  "trackingCode",
  "status",
  "estimatedDeliveryAt",
  "shippedAt",
  "deliveredAt",
  "cancelledAt",
  "createdAt"
].sort();

function assertDatabase() {
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(mongoose.connection.readyState, 1);
  assert.equal(mongoose.connection.name, DB);

  assert([
    "127.0.0.1",
    "localhost",
    "::1"
  ].includes(mongoose.connection.host));
}

before(async () => {
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(mongoose.connection.readyState, 0);

  replica = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      storageEngine: "wiredTiger"
    }
  });

  await mongoose.connect(
    replica.getUri(),
    { dbName: DB }
  );

  assertDatabase();

  await Delivery.init();

  delivery = await Delivery.create({
    order,
    driver,
    trackingCode: CODE,
    status: S.CONFIRMED,
    createdAt,
    estimatedDeliveryAt: new Date(
      "2026-01-01T13:00:00Z"
    ),
    trackingHistory: [
      createTrackingEvent({
        previousStatus: null,
        status: S.PENDING,
        changedBy: String(actor),
        occurredAt: createdAt
      }),
      createTrackingEvent({
        previousStatus: S.PENDING,
        status: S.CONFIRMED,
        changedBy: String(actor),
        occurredAt: confirmedAt,
        notes: "Nota interna",
        location: "Deposito"
      })
    ]
  });

  // Insercion directa exclusivamente en la BD de tests
  // para representar un documento antiguo.

  legacy = await Delivery.collection.insertOne({
    order,
    driver,
    status: S.PENDING,
    createdAt,
    updatedAt: createdAt,
    __v: 0
  });
});

after(async () => {
  try {
    await mongoose.disconnect();
  } finally {
    if (replica) {
      await replica.stop();
    }
  }
});

// GRUPO 1: RESUMEN DE TRACKING (8)

test("01 - Encuentra envio por codigo", async () => {
  const result =
    await repository.getTrackingSummaryByCode(CODE);

  assert.equal(
    String(result._id),
    String(delivery._id)
  );

  assert.equal(result.trackingCode, CODE);
  assert.equal(result.status, S.CONFIRMED);
});

test("02 - Proyeccion exacta de resumen", async () => {
  const result =
    await repository.getTrackingSummaryByCode(CODE);

  assert.deepEqual(
    Object.keys(result).sort(),
    summaryKeys
  );
});

test("03 - Conserva referencias de autorizacion", async () => {
  const result =
    await repository.getTrackingSummaryByCode(CODE);

  assert.equal(String(result.order), String(order));
  assert.equal(String(result.driver), String(driver));
});

test("04 - Excluye historial completo", async () => {
  const result =
    await repository.getTrackingSummaryByCode(CODE);

  assert(!Object.hasOwn(result, "trackingHistory"));
});

test("05 - Excluye campos internos", async () => {
  const result =
    await repository.getTrackingSummaryByCode(CODE);

  for (const field of [
    "__v", "proofs", "updatedAt"
  ]) {
    assert(!Object.hasOwn(result, field));
  }
});

test("06 - Codigo inexistente devuelve null", async () => {
  const result =
    await repository.getTrackingSummaryByCode(
      "SN-0000000000000000"
    );

  assert.equal(result, null);
});

test("07 - Codigo no canonico no coincide", async () => {
  const result =
    await repository.getTrackingSummaryByCode(
      CODE.toLowerCase()
    );

  assert.equal(result, null);
});

test("08 - Resultado lean", async () => {
  const result =
    await repository.getTrackingSummaryByCode(CODE);

  assert(!(result instanceof mongoose.Document));
  assert.equal(typeof result.save, "undefined");
});

// GRUPO 2: HISTORIAL (10)

test("09 - Encuentra historial por ID", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  assert.equal(result.trackingHistory.length, 2);
});

test("10 - Proyeccion exacta del historial", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  assert.deepEqual(
    Object.keys(result).sort(),
    [...summaryKeys, "trackingHistory"].sort()
  );
});

test("11 - Proyeccion exacta de movimientos", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  const expected = [
    "previousStatus",
    "status",
    "occurredAt",
    "notes",
    "location",
    "changedBy"
  ].sort();

  for (const event of result.trackingHistory) {
    assert.deepEqual(
      Object.keys(event).sort(),
      expected
    );
  }
});

test("12 - Conserva orden cronologico", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  assert.deepEqual(
    result.trackingHistory.map(e => e.status),
    [S.PENDING, S.CONFIRMED]
  );

  assert.deepEqual(
    result.trackingHistory.map(e => e.occurredAt),
    [createdAt, confirmedAt]
  );
});

test("13 - Conserva actor del movimiento", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  assert.equal(
    String(result.trackingHistory[1].changedBy),
    String(actor)
  );
});

test("14 - Conserva notas y ubicacion", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  assert.equal(
    result.trackingHistory[1].notes,
    "Nota interna"
  );

  assert.equal(
    result.trackingHistory[1].location,
    "Deposito"
  );
});

test("15 - Excluye comprobantes y version", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  assert(!Object.hasOwn(result, "proofs"));
  assert(!Object.hasOwn(result, "__v"));
});

test("16 - ID inexistente devuelve null", async () => {
  const result =
    await repository.getTrackingHistoryById(
      new mongoose.Types.ObjectId()
    );

  assert.equal(result, null);
});

test("17 - Historial lean", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  assert(!(result instanceof mongoose.Document));

  assert(!(
    result.trackingHistory[0] instanceof
    mongoose.Document
  ));
});

test("18 - Documento antiguo sin historial", async () => {
  const result =
    await repository.getTrackingHistoryById(
      legacy.insertedId
    );

  assert.equal(
    String(result._id),
    String(legacy.insertedId)
  );

  assert.equal(result.trackingHistory, undefined);

  const payload =
    buildTrackingHistory(result, ROLES.USER);

  assert.equal(payload.historyAvailable, false);
  assert.deepEqual(payload.history, []);
});

// GRUPO 3: INTEGRACION DE CONTRATOS (6)

test("19 - Resumen compatible con DTO", async () => {
  const result =
    await repository.getTrackingSummaryByCode(CODE);

  const payload =
    buildTrackingSummary(result, ROLES.USER);

  assert.equal(payload.trackingCode, CODE);
  assert.equal(payload.status, S.CONFIRMED);
  assert(!Object.hasOwn(payload, "driver"));
  assert(!Object.hasOwn(payload, "order"));
});

test("20 - Historial ADMIN compatible", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  const payload =
    buildTrackingHistory(result, ROLES.ADMIN);

  assert.equal(payload.totalEvents, 2);

  assert.equal(
    payload.history[1].changedBy,
    String(actor)
  );
});

test("21 - Historial DRIVER compatible", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  const payload =
    buildTrackingHistory(result, ROLES.DRIVER);

  assert.equal(
    payload.history[1].notes,
    "Nota interna"
  );

  assert(!Object.hasOwn(
    payload.history[1], "changedBy"
  ));
});

test("22 - Historial USER compatible", async () => {
  const result =
    await repository.getTrackingHistoryById(
      delivery._id
    );

  const payload =
    buildTrackingHistory(result, ROLES.USER);

  assert.deepEqual(
    Object.keys(payload.history[1]).sort(),
    ["occurredAt", "previousStatus", "status"]
  );
});

test("23 - Consultas anteriores conservadas", async () => {
  const byId =
    await repository.getById(delivery._id);

  const byCode =
    await repository.getByTrackingCode(CODE);

  assert.equal(byId.trackingHistory.length, 2);
  assert.equal(byCode.trackingHistory.length, 2);
  assert.equal(byId.__v, byCode.__v);
});

test("24 - Consultas no modifican persistencia", async () => {
  assertDatabase();

  const before =
    await Delivery.findById(delivery._id).lean();

  await repository.getTrackingSummaryByCode(CODE);

  await repository.getTrackingHistoryById(
    delivery._id
  );

  const after =
    await Delivery.findById(delivery._id).lean();

  assert.deepEqual(after, before);
});

// GRUPO 4: INDICE Y AISLAMIENTO (4)

test("25 - Indice unico de tracking disponible", async () => {
  assertDatabase();

  const indexes =
    await Delivery.collection.indexes();

  const index = indexes.find(
    item =>
      item.name === "delivery_tracking_code_unique"
  );

  assert(index);
  assert.equal(index.unique, true);

  assert.deepEqual(
    index.partialFilterExpression,
    { trackingCode: { $type: "string" } }
  );
});

test("26 - Consulta compatible con indice parcial", async () => {
  const result = await Delivery.findOne({
    trackingCode: {
      $eq: CODE,
      $type: "string"
    }
  })
    .select("_id trackingCode status")
    .hint("delivery_tracking_code_unique")
    .lean();

  assert.equal(result.trackingCode, CODE);
});

test("27 - Indice examina una clave y un documento", async () => {
  const explanation = await Delivery.find({
    trackingCode: {
      $eq: CODE,
      $type: "string"
    }
  })
    .select("_id trackingCode status")
    .hint("delivery_tracking_code_unique")
    .explain("executionStats");

  const stats = explanation.executionStats;

  assert.equal(stats.nReturned, 1);
  assert.equal(stats.totalKeysExamined, 1);
  assert.equal(stats.totalDocsExamined, 1);
});

test("28 - Base de datos aislada", () => {
  assertDatabase();
});
