import { test } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import Delivery from "../src/models/Delivery.js";

import {
  DELIVERY_STATUS as S,
  DELIVERY_TRANSITIONS,
  DELIVERY_TERMINAL_STATES
} from "../src/constants/index.js";

import {
  validateDeliveryId,
  validateDeliveryStatus,
  validateTrackingCode,
  parseDeliveryDate,
  validateDeliveryDates,
  validateTrackingDetails
} from "../src/utils/deliveryValidation.js";

import {
  generateTrackingCode,
  generateLegacyTrackingCode
} from "../src/utils/trackingCode.js";

import {
  MAX_TRACKING_EVENTS,
  validateDeliveryTransition,
  createTrackingEvent,
  validateTrackingHistory,
  assertTrackingCapacity,
  minimumTrackingSteps,
  assertTrackingTransitionCapacity,
  validateTrackingUpdate,
  assertTrackingActorAllowed
} from "../src/utils/trackingValidation.js";

const ID = "507f1f77bcf86cd799439011";
const START = new Date("2026-01-01T10:00:00Z");
const LATER = new Date("2026-01-01T11:00:00Z");
const EARLIER = new Date("2026-01-01T09:00:00Z");

const EXPECTED_TRANSITIONS = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["PREPARING", "CANCELLED"],
  PREPARING: ["IN_TRANSIT", "CANCELLED"],
  IN_TRANSIT: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED", "FAILED"],
  FAILED: ["IN_TRANSIT", "CANCELLED"],
  DELIVERED: [],
  CANCELLED: []
};

function expectError(operation, status, code) {
  assert.throws(operation, error =>
    error.name === "CustomError" &&
    error.status === status &&
    error.code === code
  );
}

function invalid(operation) {
  expectError(operation, 400, "VALIDATION_ERROR");
}

function conflict(operation) {
  expectError(operation, 409, "RESOURCE_CONFLICT");
}

function buildHistory(states) {
  return states.map((status, index) =>
    createTrackingEvent({
      status,
      previousStatus:
        index === 0 ? null : states[index - 1],
      occurredAt: new Date(
        START.getTime() + index * 1000
      ),
      changedBy: ID
    })
  );
}

function newDelivery(extra = {}) {
  return new Delivery({
    order: new mongoose.Types.ObjectId(),
    driver: new mongoose.Types.ObjectId(),
    ...extra
  });
}

// Estados y transiciones: 8 tests.

test("Delivery declara exactamente los ocho estados esperados", () => {
  assert.deepEqual(
    Object.values(S).sort(),
    Object.keys(EXPECTED_TRANSITIONS).sort()
  );
});

test("La matriz de transiciones coincide con las reglas logisticas", () => {
  assert.deepEqual(
    DELIVERY_TRANSITIONS,
    EXPECTED_TRANSITIONS
  );
});

test("Las constantes del dominio son inmutables", () => {
  assert(Object.isFrozen(S));
  assert(Object.isFrozen(DELIVERY_TRANSITIONS));
  assert(Object.isFrozen(DELIVERY_TERMINAL_STATES));

  for (const transitions of Object.values(
    DELIVERY_TRANSITIONS
  )) {
    assert(Object.isFrozen(transitions));
  }
});

test("Los estados terminales son DELIVERED y CANCELLED", () => {
  assert.deepEqual(
    DELIVERY_TERMINAL_STATES,
    [S.DELIVERED, S.CANCELLED]
  );
});

test("Acepta todas las transiciones autorizadas", () => {
  for (const [previousStatus, transitions] of
    Object.entries(EXPECTED_TRANSITIONS)) {
    for (const status of transitions) {
      assert.deepEqual(
        validateDeliveryTransition(
          previousStatus,
          status
        ),
        { previousStatus, status }
      );
    }
  }
});

test("Rechaza todas las transiciones no autorizadas", () => {
  for (const previous of Object.keys(
    EXPECTED_TRANSITIONS
  )) {
    for (const next of Object.keys(
      EXPECTED_TRANSITIONS
    )) {
      if (!EXPECTED_TRANSITIONS[previous].includes(next)) {
        conflict(() =>
          validateDeliveryTransition(previous, next)
        );
      }
    }
  }
});

test("Rechaza estados desconocidos o invalidos", () => {
  for (const value of [
    "UNKNOWN", "", null, undefined, 1, {}
  ]) {
    invalid(() => validateDeliveryStatus(value));
  }
});

test("Permite reintentar una entrega fallida", () => {
  assert.deepEqual(
    validateDeliveryTransition(S.FAILED, S.IN_TRANSIT),
    {
      previousStatus: S.FAILED,
      status: S.IN_TRANSIT
    }
  );
});

// Identificadores y codigos: 8 tests.

test("Normaliza identificadores ObjectId", () => {
  assert.equal(validateDeliveryId(ID), ID);
  assert.equal(
    validateDeliveryId(ID.toUpperCase()),
    ID
  );
});

test("Rechaza identificadores invalidos", () => {
  for (const value of [
    "", "invalid", null, undefined, 123, {},
    "507f1f77bcf86cd79943901"
  ]) {
    invalid(() => validateDeliveryId(value));
  }
});

test("Genera codigos de tracking con formato valido", () => {
  assert.match(
    generateTrackingCode(),
    /^SN-[A-F0-9]{16}$/
  );
});

test("Genera 1000 codigos sin colisiones observadas", () => {
  const codes = new Set(
    Array.from(
      { length: 1000 },
      () => generateTrackingCode()
    )
  );

  assert.equal(codes.size, 1000);
});

test("Normaliza codigos de seguimiento", () => {
  assert.equal(
    validateTrackingCode(" sn-0123456789abcdef "),
    "SN-0123456789ABCDEF"
  );
});

test("Rechaza codigos de seguimiento invalidos", () => {
  for (const value of [
    "", "SN-123", "INVALID",
    "SN-G123456789ABCDEF", null, 123
  ]) {
    invalid(() => validateTrackingCode(value));
  }
});

test("Genera codigos anteriores deterministas", () => {
  const expected = generateLegacyTrackingCode(ID);

  assert.match(expected, /^SN-[A-F0-9]{16}$/);

  assert.equal(
    generateLegacyTrackingCode(ID.toUpperCase()),
    expected
  );

  assert.equal(
    generateLegacyTrackingCode(
      new mongoose.Types.ObjectId(ID)
    ),
    expected
  );
});

test("Rechaza identificadores invalidos en codigos anteriores", () => {
  invalid(() => generateLegacyTrackingCode("INVALID"));
});

// Fechas y cronologia: 8 tests.

test("Acepta fechas ISO con zona horaria", () => {
  assert.equal(
    parseDeliveryDate(
      "2026-01-01T10:00:00Z",
      "createdAt"
    ).getTime(),
    START.getTime()
  );

  assert.equal(
    parseDeliveryDate(
      "2026-01-01T07:00:00-03:00",
      "createdAt"
    ).getTime(),
    START.getTime()
  );
});

test("Clona fechas y admite valores opcionales", () => {
  const result = parseDeliveryDate(START, "createdAt");

  assert.notEqual(result, START);
  assert.equal(result.getTime(), START.getTime());

  assert.equal(
    parseDeliveryDate(null, "deliveredAt"),
    null
  );

  assert.equal(
    parseDeliveryDate(undefined, "deliveredAt"),
    null
  );
});

test("Rechaza fechas inexistentes o mal formadas", () => {
  for (const value of [
    "2026-02-30T10:00:00Z",
    "2026-01-01T25:00:00Z",
    "2026-01-01",
    "2026-01-01T10:00:00",
    "2026-01-01T10:00:00+24:00",
    new Date("invalid"),
    123
  ]) {
    invalid(() =>
      parseDeliveryDate(value, "createdAt")
    );
  }
});

test("Valida correctamente los anos bisiestos", () => {
  assert(
    parseDeliveryDate(
      "2024-02-29T10:00:00Z",
      "createdAt"
    ) instanceof Date
  );

  invalid(() =>
    parseDeliveryDate(
      "2026-02-29T10:00:00Z",
      "createdAt"
    )
  );
});

test("Acepta una cronologia logistica coherente", () => {
  const result = validateDeliveryDates({
    createdAt: START,
    estimatedDeliveryAt: LATER,
    shippedAt: START,
    deliveredAt: LATER
  });

  assert.equal(
    result.deliveredAt.getTime(),
    LATER.getTime()
  );

  assert.equal(result.cancelledAt, null);
});

test("Rechaza fechas anteriores a la creacion", () => {
  for (const field of [
    "estimatedDeliveryAt",
    "shippedAt",
    "deliveredAt",
    "cancelledAt"
  ]) {
    invalid(() =>
      validateDeliveryDates({
        createdAt: START,
        [field]: EARLIER
      })
    );
  }
});

test("Rechaza entrega o cancelacion anterior al despacho", () => {
  for (const field of [
    "deliveredAt",
    "cancelledAt"
  ]) {
    invalid(() =>
      validateDeliveryDates({
        createdAt: EARLIER,
        shippedAt: LATER,
        [field]: START
      })
    );
  }
});

test("Rechaza entrega y cancelacion simultaneas", () => {
  invalid(() =>
    validateDeliveryDates({
      createdAt: START,
      deliveredAt: LATER,
      cancelledAt: LATER
    })
  );
});

// Eventos e historial: 10 tests.

test("Crea un movimiento inicial PENDING", () => {
  const event = createTrackingEvent({
    status: S.PENDING
  });

  assert.equal(event.previousStatus, null);
  assert.equal(event.status, S.PENDING);
  assert.equal(event.changedBy, null);
  assert(event.occurredAt instanceof Date);
});

test("Rechaza movimientos iniciales incorrectos", () => {
  for (const status of Object.values(S)) {
    if (status !== S.PENDING) {
      invalid(() =>
        createTrackingEvent({ status })
      );
    }
  }
});

test("Normaliza responsable y detalles de tracking", () => {
  const event = createTrackingEvent({
    status: S.PENDING,
    changedBy: ID.toUpperCase(),
    notes: "  Envio creado  ",
    location: "  Deposito  "
  });

  assert.equal(event.changedBy, ID);
  assert.equal(event.notes, "Envio creado");
  assert.equal(event.location, "Deposito");
});

test("Controla limites y tipos de detalles", () => {
  assert.equal(
    validateTrackingDetails({
      notes: "a".repeat(500),
      location: "b".repeat(200)
    }).notes.length,
    500
  );

  invalid(() =>
    validateTrackingDetails({
      notes: "a".repeat(501)
    })
  );

  invalid(() =>
    validateTrackingDetails({
      location: "b".repeat(201)
    })
  );

  invalid(() =>
    validateTrackingDetails({ notes: 123 })
  );
});

test("Rechaza responsables y fechas de evento invalidos", () => {
  invalid(() =>
    createTrackingEvent({
      status: S.PENDING,
      changedBy: "INVALID"
    })
  );

  invalid(() =>
    createTrackingEvent({
      status: S.PENDING,
      occurredAt: null
    })
  );
});

test("Valida ciclo completo con entrega exitosa", () => {
  const history = buildHistory([
    S.PENDING,
    S.CONFIRMED,
    S.PREPARING,
    S.IN_TRANSIT,
    S.OUT_FOR_DELIVERY,
    S.DELIVERED
  ]);

  assert.equal(
    validateTrackingHistory(
      history,
      S.DELIVERED,
      START
    ),
    true
  );
});

test("Valida ciclo con entrega fallida y reintento", () => {
  const history = buildHistory([
    S.PENDING,
    S.CONFIRMED,
    S.PREPARING,
    S.IN_TRANSIT,
    S.OUT_FOR_DELIVERY,
    S.FAILED,
    S.IN_TRANSIT,
    S.OUT_FOR_DELIVERY,
    S.DELIVERED
  ]);

  assert.equal(
    validateTrackingHistory(
      history,
      S.DELIVERED,
      START
    ),
    true
  );
});

test("Rechaza historiales vacios o discontinuos", () => {
  invalid(() =>
    validateTrackingHistory([], S.PENDING)
  );

  invalid(() =>
    validateTrackingHistory(null, S.PENDING)
  );

  const history = buildHistory([
    S.PENDING,
    S.CONFIRMED,
    S.PREPARING
  ]);

  history.splice(1, 1);

  invalid(() =>
    validateTrackingHistory(history, S.PREPARING)
  );
});

test("Rechaza cronologia o estado final inconsistente", () => {
  const history = buildHistory([
    S.PENDING,
    S.CONFIRMED
  ]);

  invalid(() =>
    validateTrackingHistory(history, S.PENDING)
  );

  invalid(() =>
    validateTrackingHistory(
      history,
      S.CONFIRMED,
      LATER
    )
  );

  history[1].occurredAt = EARLIER;

  invalid(() =>
    validateTrackingHistory(history, S.CONFIRMED)
  );
});

test("Controla capacidad maxima del historial", () => {
  assert.equal(MAX_TRACKING_EVENTS, 100);

  assert.equal(
    assertTrackingCapacity(
      Array(MAX_TRACKING_EVENTS - 1).fill({})
    ),
    true
  );

  conflict(() =>
    assertTrackingCapacity(
      Array(MAX_TRACKING_EVENTS).fill({})
    )
  );
});

// Modelo Delivery: 6 tests.

test("Modelo Delivery genera valores iniciales validos", async () => {
  const delivery = newDelivery();

  await delivery.validate();

  assert.equal(delivery.status, S.PENDING);
  assert.match(
    delivery.trackingCode,
    /^SN-[A-F0-9]{16}$/
  );

  assert.equal(delivery.trackingHistory.length, 0);
  assert.equal(delivery.shippedAt, null);
  assert.equal(delivery.deliveredAt, null);
  assert.equal(delivery.cancelledAt, null);
});

test("Modelo Delivery exige pedido y repartidor", async () => {
  const delivery = new Delivery();

  await assert.rejects(
    delivery.validate(),
    error =>
      error.name === "ValidationError" &&
      Boolean(error.errors.order) &&
      Boolean(error.errors.driver)
  );
});

test("Modelo Delivery rechaza estados y codigos invalidos", async () => {
  const delivery = newDelivery({
    status: "INVALID",
    trackingCode: "INVALID"
  });

  await assert.rejects(
    delivery.validate(),
    error =>
      error.name === "ValidationError" &&
      Boolean(error.errors.status) &&
      Boolean(error.errors.trackingCode)
  );
});

test("Documentos anteriores no reciben codigos ficticios", () => {
  const raw = {
    _id: new mongoose.Types.ObjectId(ID),
    status: S.PENDING
  };

  assert.equal(
    Delivery.hydrate(raw).trackingCode,
    undefined
  );

  assert.equal(
    Delivery.hydrate(raw).trackingCode,
    undefined
  );
});

test("Modelo Delivery declara cinco indices y tracking unico", () => {
  const indexes = Delivery.schema.indexes();

  assert.equal(indexes.length, 5);

  const trackingIndex = indexes.find(
    ([key]) => key.trackingCode === 1
  );

  assert(trackingIndex);
  assert.equal(trackingIndex[1].unique, true);

  assert.deepEqual(
    trackingIndex[1].partialFilterExpression,
    { trackingCode: { $type: "string" } }
  );

  assert.equal(
    Delivery.schema.path("trackingCode").options.immutable,
    true
  );
});

test("Modelo Delivery rechaza mas de 100 movimientos", async () => {
  const event = createTrackingEvent({
    status: S.PENDING
  });

  const delivery = newDelivery({
    trackingHistory: Array.from(
      { length: MAX_TRACKING_EVENTS + 1 },
      () => ({ ...event })
    )
  });

  await assert.rejects(
    delivery.validate(),
    error =>
      error.name === "ValidationError" &&
      Boolean(error.errors.trackingHistory)
  );
});

// CAPACIDAD SEGURA DE FINALIZACION

const capacityMinimums = {
  PENDING: 1,
  CONFIRMED: 1,
  PREPARING: 1,
  IN_TRANSIT: 2,
  OUT_FOR_DELIVERY: 1,
  FAILED: 1,
  DELIVERED: 0,
  CANCELLED: 0
};

const capacityConflict = error =>
  error.status === 409 &&
  error.code === "RESOURCE_CONFLICT";

const capacityInvalid = error =>
  error.status === 400 &&
  error.code === "VALIDATION_ERROR";

// Fixture aislado para comprobar capacidad.
// La validacion completa del historial pertenece
// a validateTrackingHistory y al repository.
function capacityHistory(length, status) {
  return Array.from(
    { length },
    () => ({ status })
  );
}

// GRUPO 1: RUTAS MINIMAS (8 TESTS)

for (const [status, expected] of Object.entries(
  capacityMinimums
)) {
  test(
    `Capacidad segura - Ruta minima ${status}`,
    () => {
      assert.equal(
        minimumTrackingSteps(status),
        expected
      );
    }
  );
}

// GRUPO 2: LIMITES POR TRANSICION (12 TESTS)

const capacityCases = [
  ["PENDING", "CONFIRMED", 98, true],
  ["PENDING", "CONFIRMED", 99, false],
  ["PENDING", "CANCELLED", 99, true],
  ["CONFIRMED", "PREPARING", 98, true],
  ["PREPARING", "IN_TRANSIT", 97, true],
  ["PREPARING", "IN_TRANSIT", 98, false],
  ["IN_TRANSIT", "OUT_FOR_DELIVERY", 98, true],
  ["IN_TRANSIT", "OUT_FOR_DELIVERY", 99, false],
  ["OUT_FOR_DELIVERY", "DELIVERED", 99, true],
  ["OUT_FOR_DELIVERY", "FAILED", 99, false],
  ["FAILED", "IN_TRANSIT", 99, false],
  ["FAILED", "CANCELLED", 99, true]
];

for (const [
  current,
  next,
  length,
  allowed
] of capacityCases) {
  test(
    `Capacidad segura - ${current} a ${next} con ${length}`,
    () => {
      const history = capacityHistory(
        length,
        current
      );

      const operation = () =>
        assertTrackingTransitionCapacity(
          history,
          next
        );

      if (allowed) {
        assert.equal(operation(), true);
      } else {
        assert.throws(
          operation,
          capacityConflict
        );
      }
    }
  );
}

// GRUPO 3: ROBUSTEZ (10 TESTS)

test("Capacidad segura - Estado desconocido", () => {
  assert.throws(
    () => minimumTrackingSteps("UNKNOWN"),
    capacityInvalid
  );
});

test("Capacidad segura - Historial null", () => {
  assert.throws(
    () => assertTrackingTransitionCapacity(
      null,
      "CONFIRMED"
    ),
    capacityInvalid
  );
});

test("Capacidad segura - Historial vacio", () => {
  assert.throws(
    () => assertTrackingTransitionCapacity(
      [],
      "CONFIRMED"
    ),
    capacityInvalid
  );
});

test("Capacidad segura - Ultimo evento invalido", () => {
  assert.throws(
    () => assertTrackingTransitionCapacity(
      [null],
      "CONFIRMED"
    ),
    capacityInvalid
  );
});

test("Capacidad segura - Estado actual invalido", () => {
  assert.throws(
    () => assertTrackingTransitionCapacity(
      [{ status: "UNKNOWN" }],
      "CONFIRMED"
    ),
    capacityInvalid
  );
});

test("Capacidad segura - Estado siguiente invalido", () => {
  assert.throws(
    () => assertTrackingTransitionCapacity(
      [{ status: "PENDING" }],
      "UNKNOWN"
    ),
    capacityInvalid
  );
});

test("Capacidad segura - Transicion prohibida", () => {
  assert.throws(
    () => assertTrackingTransitionCapacity(
      [{ status: "PENDING" }],
      "DELIVERED"
    ),
    capacityConflict
  );
});

test("Capacidad segura - Estado terminal protegido", () => {
  assert.throws(
    () => assertTrackingTransitionCapacity(
      [{ status: "DELIVERED" }],
      "FAILED"
    ),
    capacityConflict
  );
});

test("Capacidad segura - Historial agotado", () => {
  assert.throws(
    () => assertTrackingTransitionCapacity(
      capacityHistory(100, "FAILED"),
      "CANCELLED"
    ),
    capacityConflict
  );
});

test("Capacidad segura - No modifica historial", () => {
  const history = capacityHistory(
    99,
    "FAILED"
  );

  const original = structuredClone(history);

  assert.equal(
    assertTrackingTransitionCapacity(
      history,
      "CANCELLED"
    ),
    true
  );

  assert.throws(
    () => assertTrackingTransitionCapacity(
      history,
      "IN_TRANSIT"
    ),
    capacityConflict
  );

  assert.deepEqual(history, original);
});

// VALIDACION Y AUTORIZACION DE TRACKING

const trackingAdmin = {
  id: "aaaaaaaaaaaaaaaaaaaaaaaa",
  role: "ADMIN"
};

const trackingDriver = {
  id: "bbbbbbbbbbbbbbbbbbbbbbbb",
  role: "DRIVER"
};

const trackingOtherDriver = {
  id: "cccccccccccccccccccccccc",
  role: "DRIVER"
};

const trackingError = (status, code) =>
  error =>
    error.status === status &&
    error.code === code;

const trackingInvalid = trackingError(
  400,
  "VALIDATION_ERROR"
);

const trackingForbidden = trackingError(
  403,
  "FORBIDDEN"
);

const trackingNotFound = trackingError(
  404,
  "RESOURCE_NOT_FOUND"
);

function trackingDelivery(status) {
  return {
    status,
    driver: trackingDriver.id
  };
}

// GRUPO 1: VALIDACION DEL CUERPO (20 TESTS)

test("Tracking update - Normalizacion", () => {
  assert.deepEqual(
    validateTrackingUpdate({
      status: "IN_TRANSIT",
      notes: "  Retirado  ",
      location: "  Buenos Aires  "
    }),
    {
      status: "IN_TRANSIT",
      notes: "Retirado",
      location: "Buenos Aires"
    }
  );
});

test("Tracking update - Campos opcionales", () => {
  assert.deepEqual(
    validateTrackingUpdate({
      status: "CONFIRMED"
    }),
    {
      status: "CONFIRMED",
      notes: "",
      location: ""
    }
  );
});

test("Tracking update - Longitudes maximas", () => {
  const result = validateTrackingUpdate({
    status: "FAILED",
    notes: "a".repeat(500),
    location: "b".repeat(200)
  });

  assert.equal(result.notes.length, 500);
  assert.equal(result.location.length, 200);
});

const trackingInvalidBodies = [
  ["null", null],
  ["undefined", undefined],
  ["array", []],
  ["string", "CONFIRMED"],
  ["vacio", {}],
  ["estado desconocido", { status: "UNKNOWN" }],
  ["estado minuscula", { status: "confirmed" }],
  ["estado null", { status: null }],
  ["operador", { status: { $ne: null } }],
  ["notes numerico", {
    status: "FAILED",
    notes: 123
  }],
  ["location objeto", {
    status: "FAILED",
    location: {}
  }],
  ["notes demasiado largo", {
    status: "FAILED",
    notes: "a".repeat(501)
  }],
  ["location demasiado largo", {
    status: "FAILED",
    location: "b".repeat(201)
  }],
  ["changedBy protegido", {
    status: "CONFIRMED",
    changedBy: trackingAdmin.id
  }],
  ["occurredAt protegido", {
    status: "CONFIRMED",
    occurredAt: new Date()
  }],
  ["previousStatus protegido", {
    status: "CONFIRMED",
    previousStatus: "PENDING"
  }],
  ["campos internos protegidos", {
    status: "CONFIRMED",
    __v: 0,
    trackingHistory: []
  }]
];

for (const [name, body] of trackingInvalidBodies) {
  test(`Tracking update - Rechaza ${name}`, () => {
    assert.throws(
      () => validateTrackingUpdate(body),
      trackingInvalid
    );
  });
}

// GRUPO 2: AUTORIZACION (20 TESTS)

const trackingAllowedCases = [
  ["ADMIN", "PENDING", "CONFIRMED"],
  ["ADMIN", "CONFIRMED", "PREPARING"],
  ["ADMIN", "PREPARING", "IN_TRANSIT"],
  ["ADMIN", "IN_TRANSIT", "OUT_FOR_DELIVERY"],
  ["ADMIN", "OUT_FOR_DELIVERY", "DELIVERED"],
  ["ADMIN", "OUT_FOR_DELIVERY", "FAILED"],
  ["ADMIN", "FAILED", "IN_TRANSIT"],
  ["ADMIN", "FAILED", "CANCELLED"],
  ["DRIVER", "PREPARING", "IN_TRANSIT"],
  ["DRIVER", "IN_TRANSIT", "OUT_FOR_DELIVERY"],
  ["DRIVER", "OUT_FOR_DELIVERY", "DELIVERED"],
  ["DRIVER", "OUT_FOR_DELIVERY", "FAILED"],
  ["DRIVER", "FAILED", "IN_TRANSIT"]
];

for (const [
  role,
  current,
  next
] of trackingAllowedCases) {
  test(
    `Tracking permisos - ${role} ${current} a ${next}`,
    () => {
      const actor = role === "ADMIN"
        ? trackingAdmin
        : trackingDriver;

      assert.equal(
        assertTrackingActorAllowed(
          actor,
          trackingDelivery(current),
          next
        ),
        true
      );
    }
  );
}

test("Tracking permisos - DRIVER no administra", () => {
  for (const [current, next] of [
    ["PENDING", "CONFIRMED"],
    ["CONFIRMED", "PREPARING"],
    ["PENDING", "CANCELLED"],
    ["CONFIRMED", "CANCELLED"],
    ["PREPARING", "CANCELLED"],
    ["FAILED", "CANCELLED"]
  ]) {
    assert.throws(
      () => assertTrackingActorAllowed(
        trackingDriver,
        trackingDelivery(current),
        next
      ),
      trackingForbidden
    );
  }
});

test("Tracking permisos - DRIVER ajeno", () => {
  assert.throws(
    () => assertTrackingActorAllowed(
      trackingOtherDriver,
      trackingDelivery("PREPARING"),
      "IN_TRANSIT"
    ),
    trackingNotFound
  );
});

test("Tracking permisos - USER y ORGANIZER", () => {
  for (const role of ["USER", "ORGANIZER"]) {
    assert.throws(
      () => assertTrackingActorAllowed(
        { ...trackingAdmin, role },
        trackingDelivery("PREPARING"),
        "IN_TRANSIT"
      ),
      trackingForbidden
    );
  }
});

test("Tracking permisos - Sin autenticacion", () => {
  assert.throws(
    () => assertTrackingActorAllowed(
      null,
      trackingDelivery("PREPARING"),
      "IN_TRANSIT"
    ),
    trackingError(401, "UNAUTHORIZED")
  );
});

test("Tracking permisos - Identidad invalida", () => {
  assert.throws(
    () => assertTrackingActorAllowed(
      { role: "ADMIN", id: "invalid" },
      trackingDelivery("PREPARING"),
      "IN_TRANSIT"
    ),
    trackingError(401, "UNAUTHORIZED")
  );
});

test("Tracking permisos - Envio inexistente", () => {
  for (const actor of [
    trackingAdmin,
    trackingDriver
  ]) {
    assert.throws(
      () => assertTrackingActorAllowed(
        actor,
        null,
        "IN_TRANSIT"
      ),
      trackingNotFound
    );
  }
});

test("Tracking permisos - Transiciones invalidas", () => {
  for (const actor of [
    trackingAdmin,
    trackingDriver
  ]) {
    for (const [current, next] of [
      ["PENDING", "DELIVERED"],
      ["DELIVERED", "FAILED"],
      ["CANCELLED", "PENDING"],
      ["IN_TRANSIT", "IN_TRANSIT"]
    ]) {
      assert.throws(
        () => assertTrackingActorAllowed(
          actor,
          trackingDelivery(current),
          next
        ),
        trackingError(409, "RESOURCE_CONFLICT")
      );
    }
  }
});
