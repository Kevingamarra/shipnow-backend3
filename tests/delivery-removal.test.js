import { test } from "node:test";
import assert from "node:assert/strict";

import {
  DELIVERY_STATUS as S
} from "../src/constants/index.js";

import {
  validateDeliveryCancellation,
  assertDeliveryDeletionAllowed
} from "../src/utils/deliveryRemovalValidation.js";

import {
  createTrackingEvent
} from "../src/utils/trackingValidation.js";

const createdAt =
  new Date("2026-01-01T12:00:00.000Z");

const actor = "aaaaaaaaaaaaaaaaaaaaaaaa";

const invalid = error =>
  error.status === 400 &&
  error.code === "VALIDATION_ERROR";

const conflict = error =>
  error.status === 409 &&
  error.code === "RESOURCE_CONFLICT";

function fixture() {
  return {
    _id: "bbbbbbbbbbbbbbbbbbbbbbbb",
    status: S.PENDING,
    __v: 0,
    createdAt: new Date(createdAt),
    estimatedDeliveryAt: null,
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    proofs: [],
    trackingHistory: [
      createTrackingEvent({
        previousStatus: null,
        status: S.PENDING,
        changedBy: actor,
        occurredAt: new Date(createdAt)
      })
    ]
  };
}

// GRUPO 1: CANCELACION VALIDA (8)

test("Cancelacion sin datos", () => {
  assert.deepEqual(
    validateDeliveryCancellation(),
    {
      status: S.CANCELLED,
      notes: "",
      location: ""
    }
  );
});

test("Cancelacion con objeto vacio", () => {
  assert.equal(
    validateDeliveryCancellation({}).status,
    S.CANCELLED
  );
});

test("Cancelacion con notas", () => {
  assert.equal(
    validateDeliveryCancellation({
      notes: "Pedido cancelado"
    }).notes,
    "Pedido cancelado"
  );
});

test("Cancelacion con ubicacion", () => {
  assert.equal(
    validateDeliveryCancellation({
      location: "Deposito"
    }).location,
    "Deposito"
  );
});

test("Cancelacion normaliza notas", () => {
  assert.equal(
    validateDeliveryCancellation({
      notes: "  Cancelado  "
    }).notes,
    "Cancelado"
  );
});

test("Cancelacion normaliza ubicacion", () => {
  assert.equal(
    validateDeliveryCancellation({
      location: "  Deposito  "
    }).location,
    "Deposito"
  );
});

test("Cancelacion acepta limites validos", () => {
  const result = validateDeliveryCancellation({
    notes: "a".repeat(500),
    location: "b".repeat(200)
  });

  assert.equal(result.notes.length, 500);
  assert.equal(result.location.length, 200);
});

test("Cancelacion no modifica el objeto original", () => {
  const data = Object.freeze({
    notes: "  Cancelado  ",
    location: "Deposito"
  });

  validateDeliveryCancellation(data);

  assert.equal(data.notes, "  Cancelado  ");
  assert(!Object.hasOwn(data, "status"));
});

// GRUPO 2: CANCELACION INVALIDA (16)

for (const [name, data] of [
  ["null", null],
  ["array", []],
  ["string", "cancelar"],
  ["numero", 1],
  ["booleano", true],
  ["fecha", new Date()],
  ["estado inyectado", { status: S.CANCELLED }],
  ["actor inyectado", { changedBy: actor }],
  ["fecha inyectada", { occurredAt: createdAt }],
  ["operador MongoDB", { $set: { status: S.CANCELLED } }],
  ["notas numericas", { notes: 123 }],
  ["ubicacion objeto", { location: {} }],
  ["notas demasiado largas", { notes: "a".repeat(501) }],
  ["ubicacion demasiado larga", { location: "a".repeat(201) }],
  ["campo undefined", { notes: undefined }],
  ["campo symbol", { [Symbol("private")]: true }]
]) {
  test("Cancelacion rechaza " + name, () => {
    assert.throws(
      () => validateDeliveryCancellation(data),
      invalid
    );
  });
}

// GRUPO 3: ELIMINACION VALIDA (4)

test("Eliminacion de pendiente sin actividad", () => {
  assert.equal(
    assertDeliveryDeletionAllowed(fixture()),
    true
  );
});

test("Eliminacion con version incrementada", () => {
  const delivery = fixture();
  delivery.__v = 3;

  assert.equal(
    assertDeliveryDeletionAllowed(delivery),
    true
  );
});

test("Eliminacion con fecha estimada valida", () => {
  const delivery = fixture();

  delivery.estimatedDeliveryAt =
    new Date(createdAt.getTime() + 60000);

  assert.equal(
    assertDeliveryDeletionAllowed(delivery),
    true
  );
});

test("Validacion de eliminacion no modifica datos", () => {
  const delivery = fixture();
  const before = structuredClone(delivery);

  assertDeliveryDeletionAllowed(delivery);

  assert.deepEqual(delivery, before);
});

// GRUPO 4: ESTADOS PROTEGIDOS (7)

for (const status of Object.values(S)) {
  if (status === S.PENDING) continue;

  test("Eliminacion rechaza " + status, () => {
    const delivery = fixture();
    delivery.status = status;

    assert.throws(
      () => assertDeliveryDeletionAllowed(delivery),
      conflict
    );
  });
}

// GRUPO 5: INTEGRIDAD Y COMPATIBILIDAD (13)

test("Eliminacion de envio inexistente", () => {
  assert.throws(
    () => assertDeliveryDeletionAllowed(null),
    error =>
      error.status === 404 &&
      error.code === "RESOURCE_NOT_FOUND"
  );
});

for (const [name, mutate] of [
  ["version negativa", d => { d.__v = -1; }],
  ["version ausente", d => { delete d.__v; }],
  ["version insegura", d => {
    d.__v = Number.MAX_SAFE_INTEGER;
  }],
  ["comprobantes existentes", d => {
    d.proofs = [{ path: "private-proof.pdf" }];
  }],
  ["comprobantes ausentes", d => {
    delete d.proofs;
  }],
  ["historial ausente", d => {
    delete d.trackingHistory;
  }],
  ["historial vacio", d => {
    d.trackingHistory = [];
  }],
  ["multiples movimientos", d => {
    d.trackingHistory.push(d.trackingHistory[0]);
  }],
  ["historial inconsistente", d => {
    d.trackingHistory[0].status = S.CONFIRMED;
  }],
  ["fecha de despacho existente", d => {
    d.shippedAt = new Date(createdAt);
  }],
  ["fecha de entrega existente", d => {
    d.deliveredAt = new Date(createdAt);
  }],
  ["fecha de cancelacion existente", d => {
    d.cancelledAt = new Date(createdAt);
  }]
]) {
  test("Eliminacion protege " + name, () => {
    const delivery = fixture();

    mutate(delivery);

    assert.throws(
      () => assertDeliveryDeletionAllowed(delivery),
      conflict
    );
  });
}
