import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  ROLES,
  DELIVERY_STATUS as S
} from "../src/constants/index.js";

import {
  createTrackingEvent
} from "../src/utils/trackingValidation.js";

import {
  buildTrackingSummary,
  buildTrackingHistory
} from "../src/utils/trackingResponse.js";

const ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const ACTOR = "bbbbbbbbbbbbbbbbbbbbbbbb";
const CODE = "SN-ABCDEF1234567890";

const dateAt = minute =>
  new Date(
    Date.UTC(2026, 0, 1, 12, minute)
  );

function fixture() {
  return {
    _id: new mongoose.Types.ObjectId(ID),
    order: new mongoose.Types.ObjectId(),
    driver: new mongoose.Types.ObjectId(),
    trackingCode: CODE,
    status: S.CONFIRMED,
    createdAt: dateAt(0),
    updatedAt: dateAt(1),
    estimatedDeliveryAt: dateAt(30),
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    __v: 1,
    proofs: [{ path: "/private/file.pdf" }],
    password: "private-marker",
    trackingHistory: [
      createTrackingEvent({
        previousStatus: null,
        status: S.PENDING,
        changedBy: ACTOR,
        occurredAt: dateAt(0)
      }),
      createTrackingEvent({
        previousStatus: S.PENDING,
        status: S.CONFIRMED,
        changedBy: ACTOR,
        occurredAt: dateAt(1),
        notes: "Nota interna",
        location: "Deposito"
      })
    ]
  };
}

const errorIs = (status, code) =>
  error =>
    error.status === status &&
    error.code === code;

const conflict = errorIs(
  409,
  "RESOURCE_CONFLICT"
);

const forbidden = errorIs(
  403,
  "FORBIDDEN"
);

const summaryKeys = [
  "_id",
  "trackingCode",
  "status",
  "estimatedDeliveryAt",
  "shippedAt",
  "deliveredAt",
  "cancelledAt",
  "createdAt"
].sort();

// GRUPO 1: RESUMEN (10)

for (const role of [
  ROLES.ADMIN,
  ROLES.DRIVER,
  ROLES.USER
]) {
  test(`Resumen permitido para ${role}`, () => {
    const result = buildTrackingSummary(
      fixture(),
      role
    );

    assert.deepEqual(
      Object.keys(result).sort(),
      summaryKeys
    );

    assert.equal(result._id, ID);
    assert.equal(result.trackingCode, CODE);
    assert.equal(result.status, S.CONFIRMED);
  });
}

test("Resumen conserva fechas", () => {
  const result = buildTrackingSummary(
    fixture(), ROLES.USER
  );

  assert.deepEqual(
    result.estimatedDeliveryAt,
    dateAt(30)
  );

  assert.deepEqual(
    result.createdAt,
    dateAt(0)
  );
});

test("Resumen conserva fechas opcionales null", () => {
  const result = buildTrackingSummary(
    fixture(), ROLES.USER
  );

  assert.equal(result.shippedAt, null);
  assert.equal(result.deliveredAt, null);
  assert.equal(result.cancelledAt, null);
});

test("Resumen admite ID string", () => {
  const result = buildTrackingSummary({
    ...fixture(),
    _id: ID
  }, ROLES.ADMIN);

  assert.equal(result._id, ID);
});

test("Resumen admite tracking antiguo ausente", () => {
  const delivery = fixture();

  delete delivery.trackingCode;

  const result = buildTrackingSummary(
    delivery, ROLES.ADMIN
  );

  assert.equal(result.trackingCode, null);
});

test("Resumen admite tracking antiguo null", () => {
  const result = buildTrackingSummary({
    ...fixture(),
    trackingCode: null
  }, ROLES.ADMIN);

  assert.equal(result.trackingCode, null);
});

test("Resumen excluye informacion interna", () => {
  const result = buildTrackingSummary(
    fixture(), ROLES.ADMIN
  );

  for (const field of [
    "__v", "proofs", "password", "driver",
    "order", "trackingHistory", "updatedAt"
  ]) {
    assert(!Object.hasOwn(result, field));
  }
});

test("Resumen no modifica el documento", () => {
  const delivery = fixture();
  const before = JSON.stringify(delivery);

  buildTrackingSummary(delivery, ROLES.ADMIN);

  assert.equal(
    JSON.stringify(delivery),
    before
  );
});

// GRUPO 2: PRIVACIDAD DEL HISTORIAL (10)

test("ADMIN recibe campos autorizados", () => {
  const result = buildTrackingHistory(
    fixture(), ROLES.ADMIN
  );

  assert.deepEqual(
    Object.keys(result.history[1]).sort(),
    [
      "previousStatus", "status", "occurredAt",
      "notes", "location", "changedBy"
    ].sort()
  );

  assert.equal(
    result.history[1].changedBy,
    ACTOR
  );
});

test("DRIVER recibe notas y ubicacion", () => {
  const result = buildTrackingHistory(
    fixture(), ROLES.DRIVER
  );

  assert.deepEqual(
    Object.keys(result.history[1]).sort(),
    [
      "previousStatus", "status",
      "occurredAt", "notes", "location"
    ].sort()
  );

  assert.equal(
    result.history[1].notes,
    "Nota interna"
  );

  assert.equal(
    result.history[1].location,
    "Deposito"
  );
});

test("USER recibe solo campos publicables", () => {
  const result = buildTrackingHistory(
    fixture(), ROLES.USER
  );

  assert.deepEqual(
    Object.keys(result.history[1]).sort(),
    [
      "previousStatus",
      "status",
      "occurredAt"
    ].sort()
  );
});

test("USER no recibe notas privadas", () => {
  const result = buildTrackingHistory(
    fixture(), ROLES.USER
  );

  assert(!JSON.stringify(result).includes(
    "Nota interna"
  ));
});

test("USER no recibe ubicacion interna", () => {
  const result = buildTrackingHistory(
    fixture(), ROLES.USER
  );

  assert(!JSON.stringify(result).includes(
    "Deposito"
  ));
});

test("DRIVER no recibe identidad del actor", () => {
  const result = buildTrackingHistory(
    fixture(), ROLES.DRIVER
  );

  assert(!JSON.stringify(result).includes(ACTOR));
});

test("ADMIN admite actor ObjectId", () => {
  const delivery = fixture();

  delivery.trackingHistory[1].changedBy =
    new mongoose.Types.ObjectId(ACTOR);

  const result = buildTrackingHistory(
    delivery, ROLES.ADMIN
  );

  assert.equal(
    result.history[1].changedBy,
    ACTOR
  );
});

test("ADMIN admite actor historico null", () => {
  const delivery = fixture();

  delivery.trackingHistory[0].changedBy = null;

  const result = buildTrackingHistory(
    delivery, ROLES.ADMIN
  );

  assert.equal(
    result.history[0].changedBy,
    null
  );
});

test("Historial excluye campos adicionales", () => {
  const delivery = fixture();

  delivery.trackingHistory[1].privateField =
    "private-event-marker";

  const result = buildTrackingHistory(
    delivery, ROLES.ADMIN
  );

  assert(!JSON.stringify(result).includes(
    "private-event-marker"
  ));

  assert(!JSON.stringify(result).includes(
    "/private/file.pdf"
  ));
});

test("Historial no modifica el documento", () => {
  const delivery = fixture();
  const before = JSON.stringify(delivery);

  buildTrackingHistory(delivery, ROLES.USER);

  assert.equal(
    JSON.stringify(delivery),
    before
  );
});

// GRUPO 3: INTEGRIDAD Y COMPATIBILIDAD (10)

test("Historial completo y orden cronologico", () => {
  const result = buildTrackingHistory(
    fixture(), ROLES.USER
  );

  assert.equal(result.historyAvailable, true);
  assert.equal(result.totalEvents, 2);

  assert.deepEqual(
    result.history.map(event => event.status),
    [S.PENDING, S.CONFIRMED]
  );
});

test("Historial conserva fechas", () => {
  const result = buildTrackingHistory(
    fixture(), ROLES.ADMIN
  );

  assert.deepEqual(
    result.history.map(event => event.occurredAt),
    [dateAt(0), dateAt(1)]
  );
});

for (const value of [
  undefined, null, []
]) {
  test(`Historial antiguo: ${JSON.stringify(value)}`, () => {
    const result = buildTrackingHistory({
      ...fixture(),
      trackingHistory: value
    }, ROLES.USER);

    assert.equal(result.historyAvailable, false);
    assert.equal(result.totalEvents, 0);
    assert.deepEqual(result.history, []);
  });
}

test("Historial inconsistente con estado actual", () => {
  assert.throws(() =>
    buildTrackingHistory({
      ...fixture(),
      status: S.PREPARING
    }, ROLES.ADMIN),
    conflict
  );
});

test("Historial invertido rechazado", () => {
  const delivery = fixture();

  delivery.trackingHistory.reverse();

  assert.throws(() =>
    buildTrackingHistory(
      delivery, ROLES.ADMIN
    ),
    conflict
  );
});

test("Historial no array rechazado", () => {
  assert.throws(() =>
    buildTrackingHistory({
      ...fixture(),
      trackingHistory: {}
    }, ROLES.ADMIN),
    conflict
  );
});

test("Historial excedido rechazado", () => {
  const delivery = fixture();

  delivery.trackingHistory =
    Array.from(
      { length: 101 },
      () => delivery.trackingHistory[0]
    );

  assert.throws(() =>
    buildTrackingHistory(
      delivery, ROLES.ADMIN
    ),
    conflict
  );
});

test("Historial con fechas invertidas rechazado", () => {
  const delivery = fixture();

  delivery.trackingHistory[1].occurredAt =
    dateAt(-1);

  assert.throws(() =>
    buildTrackingHistory(
      delivery, ROLES.ADMIN
    ),
    conflict
  );
});

// GRUPO 4: ROBUSTEZ Y SEGURIDAD (10)

for (const role of [
  ROLES.ORGANIZER,
  undefined,
  "UNKNOWN"
]) {
  test(`Rol no permitido: ${role}`, () => {
    assert.throws(() =>
      buildTrackingSummary(fixture(), role),
      forbidden
    );

    assert.throws(() =>
      buildTrackingHistory(fixture(), role),
      forbidden
    );
  });
}

test("Documento inexistente rechazado", () => {
  assert.throws(() =>
    buildTrackingSummary(null, ROLES.ADMIN),
    conflict
  );
});

test("ID almacenado invalido rechazado", () => {
  assert.throws(() =>
    buildTrackingSummary({
      ...fixture(),
      _id: "invalid"
    }, ROLES.ADMIN),
    conflict
  );
});

test("Estado almacenado invalido rechazado", () => {
  assert.throws(() =>
    buildTrackingSummary({
      ...fixture(),
      status: "UNKNOWN"
    }, ROLES.ADMIN),
    conflict
  );
});

test("Tracking almacenado invalido rechazado", () => {
  assert.throws(() =>
    buildTrackingSummary({
      ...fixture(),
      trackingCode: "invalid"
    }, ROLES.ADMIN),
    conflict
  );
});

test("Tracking almacenado no canonico rechazado", () => {
  assert.throws(() =>
    buildTrackingSummary({
      ...fixture(),
      trackingCode: CODE.toLowerCase()
    }, ROLES.ADMIN),
    conflict
  );
});

test("Fecha de creacion ausente rechazada", () => {
  assert.throws(() =>
    buildTrackingSummary({
      ...fixture(),
      createdAt: null
    }, ROLES.ADMIN),
    conflict
  );
});

test("Suite independiente de MongoDB", () => {
  assert.equal(
    mongoose.connection.readyState,
    0
  );
});
