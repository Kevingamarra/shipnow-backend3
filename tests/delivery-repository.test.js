import assert from "node:assert/strict";
import { test, before, after } from "node:test";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";

import Delivery from "../src/models/Delivery.js";
import repository from "../src/repositories/deliveries.repository.js";
import { DELIVERY_STATUS as S } from "../src/constants/index.js";
import { generateTrackingCode } from "../src/utils/trackingCode.js";
import {
  createTrackingEvent,
  validateTrackingHistory
} from "../src/utils/trackingValidation.js";

const DB_NAME = "shipnow_delivery_repository_suite";
const oid = () => new mongoose.Types.ObjectId();
const start = new Date("2026-01-01T12:00:00Z");

const dateAt = minute =>
  new Date(start.getTime() + minute * 60000);

let mongoServer;

before(async () => {
  assert.equal(process.env.NODE_ENV, "test");
  assert.equal(mongoose.connection.readyState, 0);

  mongoServer = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      dbName: DB_NAME,
      ip: "127.0.0.1",
      storageEngine: "wiredTiger"
    }
  });

  const uri = mongoServer.getUri(DB_NAME);

  assert.match(uri, /^mongodb:\/\/127\.0\.0\.1:/);

  await mongoose.connect(uri, {
    dbName: DB_NAME,
    serverSelectionTimeoutMS: 10000
  });

  await Delivery.init();
});

after(async () => {
  try {
    await mongoose.disconnect();
  } finally {
    if (mongoServer) {
      await mongoServer.stop();
    }
  }

  assert.equal(mongoose.connection.readyState, 0);
});

async function fixture(overrides = {}) {
  const doc = await repository.create({
    order: oid(),
    driver: oid(),
    createdAt: start,
    trackingHistory: [
      createTrackingEvent({
        status: S.PENDING,
        occurredAt: start
      })
    ],
    ...overrides
  });

  return repository.getById(doc._id);
}

const expected = doc => ({
  expectedStatus: doc.status,
  expectedVersion: doc.__v
});

const read = doc => repository.getById(doc._id);

const update = (doc, changes) =>
  repository.updateDetails(
    doc._id,
    expected(doc),
    changes
  );

const move = (doc, status, minute, extra = {}) =>
  repository.transitionStatus(
    doc._id,
    expected(doc),
    {
      status,
      occurredAt: dateAt(minute),
      ...extra
    }
  );

const statusError = status =>
  error => error.status === status;

async function unchanged(doc, operation) {
  await operation();
  assert.deepEqual(await read(doc), doc);
}

async function preparing() {
  let doc = await fixture();
  doc = await move(doc, S.CONFIRMED, 1);
  return move(doc, S.PREPARING, 2);
}

async function outForDelivery() {
  let doc = await preparing();
  doc = await move(doc, S.IN_TRANSIT, 3);
  return move(doc, S.OUT_FOR_DELIVERY, 4);
}

// GRUPO 1: CREACION Y CONSULTAS (15)

test("01 - Conexion MongoDB aislada", () => {
  assert.equal(mongoose.connection.name, DB_NAME);
  assert.equal(mongoose.connection.host, "127.0.0.1");
});

test("02 - Creacion persistida", async () => {
  const doc = await fixture();
  assert(doc._id);
  assert.equal(doc.status, S.PENDING);
  assert.equal(doc.__v, 0);
  assert.deepEqual(await read(doc), doc);
});

test("03 - Generacion de tracking", async () => {
  const doc = await fixture();
  assert.match(doc.trackingCode, /^SN-[A-F0-9]{16}$/);
});

test("04 - Consulta por ID", async () => {
  const doc = await fixture();
  assert.deepEqual(
    await repository.getById(String(doc._id)),
    doc
  );
});

test("05 - ID inexistente", async () => {
  assert.equal(await repository.getById(oid()), null);
});

test("06 - Consulta por tracking", async () => {
  const doc = await fixture();

  assert.deepEqual(
    await repository.getByTrackingCode(doc.trackingCode),
    doc
  );
});

test("07 - Tracking inexistente", async () => {
  let code;

  do {
    code = generateTrackingCode();
  } while (await repository.getByTrackingCode(code));

  assert.equal(
    await repository.getByTrackingCode(code),
    null
  );
});

test("08 - Consultas lean", async () => {
  const doc = await fixture();
  const tracked = await repository.getByTrackingCode(
    doc.trackingCode
  );

  assert(!(doc instanceof mongoose.Document));
  assert(!(tracked instanceof mongoose.Document));
});

test("09 - Referencias obligatorias", async () => {
  await assert.rejects(
    repository.create({}),
    error =>
      error.name === "ValidationError" &&
      Boolean(error.errors.order) &&
      Boolean(error.errors.driver)
  );
});

test("10 - Tracking duplicado", async () => {
  const doc = await fixture();

  await assert.rejects(
    repository.create({
      order: oid(),
      driver: oid(),
      trackingCode: doc.trackingCode
    }),
    error => error.code === 11000
  );
});

test("11 - Filtro de tracking optimizado", async () => {
  const doc = await fixture();
  const original = Delivery.findOne;
  let filter;

  Delivery.findOne = function (query, ...args) {
    filter = query;
    return original.call(this, query, ...args);
  };

  try {
    assert(await repository.getByTrackingCode(
      doc.trackingCode
    ));

    assert.deepEqual(filter, {
      trackingCode: {
        $eq: doc.trackingCode,
        $type: "string"
      }
    });
  } finally {
    Delivery.findOne = original;
  }
});

test("12 - Seleccion automatica del indice", async () => {
  const doc = await fixture();
  const order = oid();
  const driver = oid();

  await Delivery.collection.insertMany(
    Array.from({ length: 1000 }, () => ({
      order,
      driver,
      status: S.PENDING,
      trackingCode: generateTrackingCode(),
      createdAt: start,
      updatedAt: start
    }))
  );

  try {
    const result = await Delivery.collection.find({
      trackingCode: {
        $eq: doc.trackingCode,
        $type: "string"
      }
    }).explain("executionStats");

    const plan = JSON.stringify(
      result.queryPlanner.winningPlan
    );

    assert(plan.includes("IXSCAN"));
    assert(plan.includes("delivery_tracking_code_unique"));
    assert(!plan.includes("COLLSCAN"));
    assert.equal(result.executionStats.nReturned, 1);
    assert.equal(result.executionStats.totalDocsExamined, 1);
    assert.equal(result.executionStats.totalKeysExamined, 1);
  } finally {
    await Delivery.collection.deleteMany({ order, driver });
  }
});

test("13 - Listado paginado", async () => {
  const order = oid();

  for (let i = 0; i < 12; i++) {
    await fixture({ order });
  }

  const first = await repository.getAll(
    { order },
    { skip: 0, limit: 10 }
  );

  const second = await repository.getAll(
    { order },
    { skip: 10, limit: 10 }
  );

  assert.equal(first.total, 12);
  assert.equal(first.deliveries.length, 10);
  assert.equal(second.deliveries.length, 2);

  const ids = [
    ...first.deliveries,
    ...second.deliveries
  ].map(doc => String(doc._id));

  assert.equal(new Set(ids).size, 12);
});

test("14 - Filtros combinados", async () => {
  const order = oid();
  const driver = oid();

  await fixture({ order, driver });
  await fixture({ order });
  await fixture({ driver });

  const result = await repository.getAll(
    { order, driver, status: S.PENDING },
    { skip: 0, limit: 10 }
  );

  assert.equal(result.total, 1);
  assert.equal(result.deliveries.length, 1);
});

test("15 - Proyeccion reducida del listado", async () => {
  const doc = await fixture();

  const result = await repository.getAll(
    { _id: doc._id },
    { skip: 0, limit: 10 }
  );

  const item = result.deliveries[0];

  assert(item);
  assert.equal(item.trackingHistory, undefined);
  assert.equal(item.proofs, undefined);
  assert.equal(item.__v, undefined);
});

// GRUPO 2: ACTUALIZACION CONTROLADA (20)

test("16 - Version inicial", async () => {
  assert.equal((await fixture()).__v, 0);
});

test("17 - Cambio de repartidor", async () => {
  const doc = await fixture();
  const driver = oid();
  const result = await update(doc, { driver });

  assert.equal(String(result.driver), String(driver));
  assert.equal(result.__v, 1);
});

test("18 - Cambio de fecha estimada", async () => {
  const doc = await fixture();

  const result = await update(doc, {
    estimatedDeliveryAt: dateAt(60)
  });

  assert.deepEqual(
    result.estimatedDeliveryAt,
    dateAt(60)
  );
});

test("19 - Actualizacion de ambos campos", async () => {
  const doc = await fixture();
  const driver = oid();

  const result = await update(doc, {
    driver,
    estimatedDeliveryAt: dateAt(60)
  });

  assert.equal(String(result.driver), String(driver));
  assert.deepEqual(result.estimatedDeliveryAt, dateAt(60));
});

test("20 - Fecha estimada opcional", async () => {
  const doc = await fixture({
    estimatedDeliveryAt: dateAt(60)
  });

  const result = await update(doc, {
    estimatedDeliveryAt: null
  });

  assert.equal(result.estimatedDeliveryAt, null);
});

test("21 - Persistencia de cambios", async () => {
  const doc = await fixture();
  const result = await update(doc, { driver: oid() });

  assert.deepEqual(await read(doc), result);
});

test("22 - Actualizacion devuelve lean", async () => {
  const result = await update(
    await fixture(),
    { driver: oid() }
  );

  assert(!(result instanceof mongoose.Document));
});

test("23 - Actualizacion de ID inexistente", async () => {
  assert.equal(
    await repository.updateDetails(
      oid(),
      { expectedStatus: S.PENDING, expectedVersion: 0 },
      { driver: oid() }
    ),
    null
  );
});

test("24 - Estado esperado incorrecto", async () => {
  const doc = await fixture();

  await unchanged(doc, async () => {
    assert.equal(
      await repository.updateDetails(
        doc._id,
        {
          expectedStatus: S.DELIVERED,
          expectedVersion: doc.__v
        },
        { driver: oid() }
      ),
      null
    );
  });
});

test("25 - Version desactualizada", async () => {
  const doc = await fixture();
  const current = await update(doc, { driver: oid() });

  await unchanged(current, async () => {
    assert.equal(await update(doc, { driver: oid() }), null);
  });
});

test("26 - Versiones invalidas", async () => {
  const doc = await fixture();

  for (const version of [
    undefined, null, -1, 1.5, "0", NaN
  ]) {
    await assert.rejects(
      repository.updateDetails(
        doc._id,
        {
          expectedStatus: doc.status,
          expectedVersion: version
        },
        { driver: oid() }
      ),
      TypeError
    );
  }
});

test("27 - Cambios vacios o invalidos", async () => {
  const doc = await fixture();

  for (const changes of [
    {}, null, undefined, [], "driver",
    { driver: undefined }
  ]) {
    await assert.rejects(update(doc, changes), TypeError);
  }
});

test("28 - Campos protegidos", async () => {
  const doc = await fixture();

  await unchanged(doc, async () => {
    for (const field of [
      "_id", "order", "trackingCode", "status",
      "trackingHistory", "shippedAt", "deliveredAt",
      "cancelledAt", "proofs", "createdAt",
      "updatedAt", "__v"
    ]) {
      await assert.rejects(
        update(doc, { [field]: null }),
        TypeError
      );
    }
  });
});

test("29 - Operadores y rutas arbitrarias", async () => {
  const doc = await fixture();

  for (const changes of [
    { $set: { status: S.DELIVERED } },
    { $inc: { __v: 10 } },
    { "trackingHistory.0.status": S.DELIVERED },
    JSON.parse('{"__proto__":{"status":"DELIVERED"}}')
  ]) {
    await assert.rejects(update(doc, changes), TypeError);
  }
});

test("30 - Cambios permitidos mezclados con prohibidos", async () => {
  const doc = await fixture();

  await unchanged(doc, async () => {
    await assert.rejects(
      update(doc, {
        driver: oid(),
        status: S.DELIVERED
      }),
      TypeError
    );
  });
});

test("31 - Repartidor requerido", async () => {
  const doc = await fixture();

  await unchanged(doc, async () => {
    await assert.rejects(
      update(doc, { driver: null }),
      error => error.name === "ValidationError"
    );
  });
});

test("32 - Fecha invalida", async () => {
  const doc = await fixture();

  await unchanged(doc, async () => {
    await assert.rejects(
      update(doc, { estimatedDeliveryAt: "invalid" }),
      error => ["CastError", "ValidationError"]
        .includes(error.name)
    );
  });
});

test("33 - Cinco actualizaciones concurrentes", async () => {
  const doc = await fixture();

  const results = await Promise.all(
    Array.from(
      { length: 5 },
      () => update(doc, { driver: oid() })
    )
  );

  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(results.filter(r => r === null).length, 4);

  const stored = await read(doc);

  assert.equal(stored.__v, doc.__v + 1);
  assert.deepEqual(stored, results.find(Boolean));
});

test("34 - Reintento con version actualizada", async () => {
  const doc = await fixture();
  const first = await update(doc, { driver: oid() });

  const second = await update(first, {
    estimatedDeliveryAt: dateAt(60)
  });

  assert.equal(second.__v, doc.__v + 2);
});

test("35 - Integridad de campos protegidos", async () => {
  const doc = await fixture();
  const result = await update(doc, { driver: oid() });

  for (const field of [
    "_id", "order", "trackingCode", "status",
    "trackingHistory", "shippedAt", "deliveredAt",
    "cancelledAt", "proofs", "createdAt"
  ]) {
    assert.deepEqual(result[field], doc[field]);
  }

  assert(result.updatedAt >= doc.updatedAt);
});

// GRUPO 3: ESTADOS E HISTORIAL (24)

test("36 - Estado e historial atomicos", async () => {
  const doc = await fixture();
  const result = await move(doc, S.CONFIRMED, 1);

  assert.equal(result.status, S.CONFIRMED);
  assert.equal(result.trackingHistory.length, 2);
  assert.equal(result.__v, doc.__v + 1);
  assert.deepEqual(await read(doc), result);
});

test("37 - Responsable y detalles", async () => {
  const doc = await fixture();
  const actor = oid();

  const result = await move(doc, S.CONFIRMED, 1, {
    changedBy: String(actor),
    notes: "Confirmado",
    location: "Deposito"
  });

  const event = result.trackingHistory.at(-1);

  assert.equal(event.previousStatus, S.PENDING);
  assert.equal(event.status, S.CONFIRMED);
  assert.equal(String(event.changedBy), String(actor));
  assert.equal(event.notes, "Confirmado");
  assert.equal(event.location, "Deposito");
  assert.deepEqual(event.occurredAt, dateAt(1));
});

test("38 - Salto de estado rechazado", async () => {
  const doc = await fixture();

  await unchanged(doc, () =>
    assert.rejects(
      move(doc, S.DELIVERED, 1),
      statusError(409)
    )
  );
});

test("39 - Estado repetido rechazado", async () => {
  const doc = await fixture();

  await unchanged(doc, () =>
    assert.rejects(
      move(doc, S.PENDING, 1),
      statusError(409)
    )
  );
});

test("40 - Estado desconocido rechazado", async () => {
  const doc = await fixture();

  await unchanged(doc, () =>
    assert.rejects(
      move(doc, "UNKNOWN", 1),
      statusError(400)
    )
  );
});

test("41 - Version invalida en transicion", async () => {
  const doc = await fixture();

  for (const version of [
    undefined, null, -1, 1.5, "0"
  ]) {
    await assert.rejects(
      repository.transitionStatus(
        doc._id,
        {
          expectedStatus: doc.status,
          expectedVersion: version
        },
        { status: S.CONFIRMED }
      ),
      TypeError
    );
  }
});

test("42 - Transicion de ID inexistente", async () => {
  assert.equal(
    await repository.transitionStatus(
      oid(),
      { expectedStatus: S.PENDING, expectedVersion: 0 },
      { status: S.CONFIRMED }
    ),
    null
  );
});

test("43 - Transicion con version desactualizada", async () => {
  const doc = await fixture();
  const current = await move(doc, S.CONFIRMED, 1);

  await unchanged(current, async () => {
    assert.equal(await move(doc, S.CANCELLED, 2), null);
  });
});

test("44 - Transicion con estado esperado incorrecto", async () => {
  const doc = await fixture();

  await unchanged(doc, async () => {
    assert.equal(
      await repository.transitionStatus(
        doc._id,
        {
          expectedStatus: S.CONFIRMED,
          expectedVersion: doc.__v
        },
        { status: S.PREPARING }
      ),
      null
    );
  });
});

test("45 - Cronologia incorrecta", async () => {
  const doc = await move(
    await fixture(),
    S.CONFIRMED,
    2
  );

  await unchanged(doc, () =>
    assert.rejects(
      move(doc, S.PREPARING, 1),
      statusError(400)
    )
  );
});

test("46 - Fecha de despacho", async () => {
  const result = await move(
    await preparing(),
    S.IN_TRANSIT,
    3
  );

  assert.deepEqual(result.shippedAt, dateAt(3));
  assert.equal(result.deliveredAt, null);
  assert.equal(result.cancelledAt, null);
});

test("47 - Reintento conserva despacho original", async () => {
  let doc = await outForDelivery();
  const shippedAt = doc.shippedAt;

  doc = await move(doc, S.FAILED, 5);
  doc = await move(doc, S.IN_TRANSIT, 6);

  assert.deepEqual(doc.shippedAt, shippedAt);
  assert.equal(doc.status, S.IN_TRANSIT);
  assert.equal(doc.trackingHistory.length, 7);
});

test("48 - Fecha de entrega definitiva", async () => {
  const result = await move(
    await outForDelivery(),
    S.DELIVERED,
    5
  );

  assert.equal(result.status, S.DELIVERED);
  assert.deepEqual(result.deliveredAt, dateAt(5));
  assert.equal(result.cancelledAt, null);
});

test("49 - Fecha de cancelacion", async () => {
  const result = await move(
    await fixture(),
    S.CANCELLED,
    1
  );

  assert.deepEqual(result.cancelledAt, dateAt(1));
  assert.equal(result.deliveredAt, null);
  assert.equal(result.shippedAt, null);
});

test("50 - Estados terminales no se reabren", async () => {
  const delivered = await move(
    await outForDelivery(),
    S.DELIVERED,
    5
  );

  const cancelled = await move(
    await fixture(),
    S.CANCELLED,
    1
  );

  for (const doc of [delivered, cancelled]) {
    await unchanged(doc, () =>
      assert.rejects(
        move(doc, S.PENDING, 6),
        statusError(409)
      )
    );
  }
});

test("51 - Cinco transiciones concurrentes", async () => {
  const doc = await fixture();

  const results = await Promise.all(
    Array.from(
      { length: 5 },
      (_, i) => move(doc, S.CONFIRMED, 1, {
        notes: "Solicitud " + i
      })
    )
  );

  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(results.filter(r => r === null).length, 4);

  const stored = await read(doc);

  assert.equal(stored.trackingHistory.length, 2);
  assert.equal(stored.__v, doc.__v + 1);
  assert.deepEqual(stored, results.find(Boolean));
});

test("52 - Concurrencia entre datos y estado", async () => {
  const doc = await fixture();

  const results = await Promise.all([
    update(doc, { driver: oid() }),
    move(doc, S.CONFIRMED, 1)
  ]);

  assert.equal(results.filter(Boolean).length, 1);

  const stored = await read(doc);

  assert.equal(stored.__v, doc.__v + 1);
  assert.deepEqual(stored, results.find(Boolean));
});

test("53 - Historial vacio rechazado", async () => {
  const doc = await fixture({ trackingHistory: [] });

  await unchanged(doc, () =>
    assert.rejects(
      move(doc, S.CONFIRMED, 1),
      statusError(400)
    )
  );
});

test("54 - Historial inconsistente rechazado", async () => {
  const doc = await fixture();

  await Delivery.collection.updateOne(
    { _id: doc._id },
    { $set: { status: S.CONFIRMED } }
  );

  const current = await read(doc);

  await unchanged(current, () =>
    assert.rejects(
      move(current, S.PREPARING, 2),
      statusError(400)
    )
  );
});

test("55 - Finalizacion segura bajo concurrencia", async () => {
  const doc = await capacityFixture(99);

  await unchanged(doc, () =>
    assert.rejects(
      move(doc, S.IN_TRANSIT, 99),
      statusError(409)
    )
  );

  const results = await Promise.all([
    move(doc, S.CANCELLED, 99),
    move(doc, S.CANCELLED, 99)
  ]);

  assert.equal(
    results.filter(Boolean).length,
    1
  );

  const stored = await read(doc);

  assert.equal(stored.status, S.CANCELLED);
  assert.equal(stored.trackingHistory.length, 100);
  assert.equal(stored.__v, doc.__v + 1);

  assert.deepEqual(
    stored.cancelledAt,
    dateAt(99)
  );

  assert.deepEqual(
    stored.trackingHistory.slice(0, 99),
    doc.trackingHistory
  );
});

test("56 - Transicion conserva campos protegidos", async () => {
  const doc = await fixture();
  const result = await move(doc, S.CONFIRMED, 1);

  for (const field of [
    "_id", "order", "driver", "trackingCode",
    "createdAt", "proofs", "estimatedDeliveryAt"
  ]) {
    assert.deepEqual(result[field], doc[field]);
  }
});

test("57 - Transicion devuelve lean", async () => {
  const result = await move(
    await fixture(),
    S.CONFIRMED,
    1
  );

  assert(!(result instanceof mongoose.Document));
});

test("58 - Tracking consistente tras transicion", async () => {
  const doc = await fixture();
  const result = await move(doc, S.CONFIRMED, 1);

  assert.deepEqual(
    await repository.getByTrackingCode(doc.trackingCode),
    result
  );
});

test("59 - Ciclo logistico completo y coherente", async () => {
  const doc = await move(
    await outForDelivery(),
    S.DELIVERED,
    5
  );

  assert.deepEqual(
    doc.trackingHistory.map(event => event.status),
    [
      S.PENDING,
      S.CONFIRMED,
      S.PREPARING,
      S.IN_TRANSIT,
      S.OUT_FOR_DELIVERY,
      S.DELIVERED
    ]
  );

  assert.equal(doc.__v, 5);

  assert.equal(
    validateTrackingHistory(
      doc.trackingHistory,
      doc.status,
      doc.createdAt
    ),
    true
  );
});

// RESERVA DE CAPACIDAD Y VERSION SEGURA

async function capacityFixture(length) {
  const states = [
    S.PENDING,
    S.CONFIRMED,
    S.PREPARING,
    S.IN_TRANSIT,
    S.OUT_FOR_DELIVERY,
    S.FAILED
  ];

  while (states.length < length) {
    states.push(
      [S.IN_TRANSIT, S.OUT_FOR_DELIVERY, S.FAILED][
        (states.length - 6) % 3
      ]
    );
  }

  const history = states.map((status, i) =>
    createTrackingEvent({
      previousStatus: i ? states[i - 1] : null,
      status,
      occurredAt: dateAt(i)
    })
  );

  return fixture({
    status: states[states.length - 1],
    shippedAt: dateAt(3),
    trackingHistory: history
  });
}

test("60 - Reintento con capacidad suficiente", async () => {
  const doc = await capacityFixture(96);

  assert.equal(doc.status, S.FAILED);

  const result = await move(
    doc,
    S.IN_TRANSIT,
    96
  );

  assert(result);

  const stored = await read(doc);

  assert.equal(stored.status, S.IN_TRANSIT);
  assert.equal(stored.trackingHistory.length, 97);
  assert.equal(stored.__v, doc.__v + 1);
  assert.deepEqual(stored.shippedAt, doc.shippedAt);
});

test("61 - Ciclo completo de entrega al limite", async () => {
  const doc = await capacityFixture(97);

  assert.equal(doc.status, S.IN_TRANSIT);

  const first = await move(
    doc,
    S.OUT_FOR_DELIVERY,
    97
  );

  assert(first);

  const second = await move(
    first,
    S.FAILED,
    98
  );

  assert(second);

  await unchanged(second, () =>
    assert.rejects(
      move(second, S.IN_TRANSIT, 99),
      statusError(409)
    )
  );

  const third = await move(
    second,
    S.CANCELLED,
    99
  );

  assert(third);

  const stored = await read(doc);

  assert.equal(stored.status, S.CANCELLED);
  assert.equal(stored.trackingHistory.length, 100);
  assert.equal(stored.__v, doc.__v + 3);
});

test("62 - Entrega exitosa cerca del limite", async () => {
  const doc = await capacityFixture(98);

  assert.equal(doc.status, S.OUT_FOR_DELIVERY);

  const failed = await move(
    doc,
    S.FAILED,
    98
  );

  assert(failed);

  // Segundo registro con historial de 99 eventos
  // que termina en OUT_FOR_DELIVERY no es posible
  // con este ciclo particular. Se verifica la
  // entrega valida desde 98 eventos.
  const another = await capacityFixture(98);

  const delivered = await move(
    another,
    S.DELIVERED,
    98
  );

  assert(delivered);

  const stored = await read(another);

  assert.equal(stored.status, S.DELIVERED);
  assert.equal(stored.trackingHistory.length, 99);
  assert.deepEqual(stored.deliveredAt, dateAt(98));
});

test("63 - Reintento y cancelacion concurrentes al limite", async () => {
  const doc = await capacityFixture(99);

  const results = await Promise.allSettled([
    move(doc, S.IN_TRANSIT, 99),
    move(doc, S.CANCELLED, 99)
  ]);

  assert.equal(results[1].status, "fulfilled");
  assert(results[1].value);

  if (results[0].status === "rejected") {
    assert(statusError(409)(results[0].reason));
  } else {
    assert.equal(results[0].value, null);
  }

  const stored = await read(doc);

  assert.equal(stored.status, S.CANCELLED);
  assert.equal(stored.trackingHistory.length, 100);
  assert.equal(stored.__v, doc.__v + 1);
});

test("64 - Historial terminal permanece protegido", async () => {
  const doc = await capacityFixture(99);

  const cancelled = await move(
    doc,
    S.CANCELLED,
    99
  );

  assert(cancelled);

  await unchanged(cancelled, () =>
    assert.rejects(
      move(cancelled, S.IN_TRANSIT, 100),
      statusError(409)
    )
  );
});

test("65 - Historial antiguo agotado no se modifica", async () => {
  const doc = await capacityFixture(100);

  assert.equal(doc.status, S.IN_TRANSIT);

  await unchanged(doc, () =>
    assert.rejects(
      move(doc, S.OUT_FOR_DELIVERY, 100),
      statusError(409)
    )
  );
});

test("66 - Version maxima rechazada", async () => {
  const doc = await capacityFixture(6);

  await unchanged(doc, () =>
    assert.rejects(
      move(
        {
          ...doc,
          __v: Number.MAX_SAFE_INTEGER
        },
        S.CANCELLED,
        6
      ),
      TypeError
    )
  );
});

test("67 - Version negativa rechazada", async () => {
  const doc = await capacityFixture(6);

  await unchanged(doc, () =>
    assert.rejects(
      move(
        { ...doc, __v: -1 },
        S.CANCELLED,
        6
      ),
      TypeError
    )
  );
});

test("68 - Estado esperado desconocido rechazado", async () => {
  const doc = await capacityFixture(6);

  await unchanged(doc, () =>
    assert.rejects(
      move(
        { ...doc, status: "UNKNOWN" },
        S.CANCELLED,
        6
      ),
      TypeError
    )
  );
});

test("69 - Estado esperado null rechazado", async () => {
  const doc = await capacityFixture(6);

  await unchanged(doc, () =>
    assert.rejects(
      move(
        { ...doc, status: null },
        S.PENDING,
        6
      ),
      TypeError
    )
  );
});
