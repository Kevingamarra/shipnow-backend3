import {
  test,
  before,
  after,
  beforeEach
} from "node:test";

import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  MongoMemoryReplSet
} from "mongodb-memory-server";

import Delivery from "../src/models/Delivery.js";

import repository from
  "../src/repositories/deliveries.repository.js";

import {
  DELIVERY_STATUS as S
} from "../src/constants/index.js";

import {
  createTrackingEvent
} from "../src/utils/trackingValidation.js";

let mongo;
let delivery;

const actor = new mongoose.Types.ObjectId().toString();
const order = new mongoose.Types.ObjectId();
const driver = new mongoose.Types.ObjectId();

const createdAt =
  new Date("2026-01-01T12:00:00.000Z");

const conflict = error =>
  error.status === 409 &&
  error.code === "RESOURCE_CONFLICT";

function dateAt(minutes) {
  return new Date(
    createdAt.getTime() + minutes * 60000
  );
}

function event(status, minutes = 1) {
  return {
    status,
    changedBy: actor,
    occurredAt: dateAt(minutes),
    notes: "Cancelacion de prueba",
    location: "Deposito"
  };
}

function assertDatabase() {
  assert.equal(process.env.NODE_ENV, "test");

  assert.equal(
    mongoose.connection.name,
    "shipnow_removal_repository_suite"
  );

  assert.equal(
    mongoose.connection.readyState,
    1
  );

  assert([
    "127.0.0.1",
    "localhost"
  ].includes(mongoose.connection.host));
}

async function stored() {
  assertDatabase();

  return Delivery.findById(
    delivery._id
  ).lean();
}

async function rawUpdate(update) {
  assertDatabase();

  await Delivery.collection.updateOne(
    { _id: delivery._id },
    update
  );
}

async function cancel(version = 0) {
  assertDatabase();

  return repository.cancel(
    String(delivery._id),
    {
      expectedStatus: S.PENDING,
      expectedVersion: version
    },
    event(S.CANCELLED)
  );
}

async function remove(version = 0) {
  assertDatabase();

  return repository.deletePending(
    String(delivery._id),
    version
  );
}

before(async () => {
  assert.equal(process.env.NODE_ENV, "test");

  assert.equal(
    mongoose.connection.readyState,
    0
  );

  mongo = await MongoMemoryReplSet.create({
    replSet: { count: 1 }
  });

  await mongoose.connect(
    mongo.getUri(),
    {
      dbName: "shipnow_removal_repository_suite"
    }
  );

  assertDatabase();

  await Delivery.init();
});

beforeEach(async () => {
  assertDatabase();

  delivery = await Delivery.create({
    order,
    driver,
    status: S.PENDING,
    createdAt,
    updatedAt: createdAt,
    trackingHistory: [
      createTrackingEvent({
        previousStatus: null,
        status: S.PENDING,
        changedBy: actor,
        occurredAt: createdAt
      })
    ]
  });
});

after(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      assertDatabase();

      await mongoose.disconnect();
    }
  } finally {
    if (mongo) {
      await mongo.stop();
    }
  }
});

// GRUPO 1: CANCELACION ATOMICA (8)

test("Cancelacion modifica estado", async () => {
  const result = await cancel();

  assert.equal(result.status, S.CANCELLED);
});

test("Cancelacion conserva el documento", async () => {
  await cancel();

  assert(await stored());
});

test("Cancelacion conserva historial inicial", async () => {
  const before = await stored();

  await cancel();

  const after = await stored();

  assert.deepEqual(
    after.trackingHistory[0],
    before.trackingHistory[0]
  );

  assert.equal(after.trackingHistory.length, 2);
});

test("Cancelacion registra actor y fecha", async () => {
  const result = await cancel();

  const last = result.trackingHistory.at(-1);

  assert.equal(String(last.changedBy), actor);
  assert.equal(last.previousStatus, S.PENDING);
  assert.equal(last.status, S.CANCELLED);

  assert.equal(
    result.cancelledAt.getTime(),
    last.occurredAt.getTime()
  );
});

test("Cancelacion incrementa version", async () => {
  const result = await cancel();

  assert.equal(result.__v, 1);
});

test("Cancelacion rechaza version obsoleta", async () => {
  const before = await stored();

  assert.equal(await cancel(1), null);

  assert.deepEqual(await stored(), before);
});

test("Cancelacion repetida no duplica eventos", async () => {
  await cancel();

  const before = await stored();

  assert.equal(await cancel(), null);

  assert.deepEqual(await stored(), before);
});

test("Cancelaciones concurrentes tienen un ganador", async () => {
  const results = await Promise.all([
    cancel(),
    cancel()
  ]);

  assert.equal(
    results.filter(Boolean).length,
    1
  );

  const result = await stored();

  assert.equal(result.status, S.CANCELLED);
  assert.equal(result.trackingHistory.length, 2);
  assert.equal(result.__v, 1);
});

// GRUPO 2: ELIMINACION CONDICIONADA (8)

test("Eliminacion de pendiente valido", async () => {
  const result = await remove();

  assert.equal(
    String(result._id),
    String(delivery._id)
  );

  assert.equal(await stored(), null);
});

test("Eliminacion inexistente devuelve null", async () => {
  const result = await repository.deletePending(
    new mongoose.Types.ObjectId().toString(),
    0
  );

  assert.equal(result, null);
});

test("Eliminacion rechaza version obsoleta", async () => {
  const before = await stored();

  assert.equal(await remove(1), null);

  assert.deepEqual(await stored(), before);
});

test("Eliminacion repetida devuelve null", async () => {
  await remove();

  assert.equal(await remove(), null);
});

test("Eliminaciones concurrentes tienen un ganador", async () => {
  const results = await Promise.all([
    remove(),
    remove()
  ]);

  assert.equal(
    results.filter(Boolean).length,
    1
  );

  assert.equal(await stored(), null);
});

test("Eliminacion no afecta otros envios", async () => {
  const other = await Delivery.create({
    order,
    driver,
    status: S.PENDING
  });

  await remove();

  assert(
    await Delivery.exists({ _id: other._id })
  );
});

test("Eliminacion rechaza ID invalido", async () => {
  await assert.rejects(
    () => repository.deletePending("invalid", 0),
    error => error.status === 400
  );
});

test("Eliminacion rechaza version invalida", async () => {
  await assert.rejects(
    () => remove(-1),
    conflict
  );

  assert(await stored());
});

// GRUPO 3: PROTECCION DE DATOS (6)

for (const [name, update] of [
  [
    "estado confirmado",
    { $set: { status: S.CONFIRMED } }
  ],
  [
    "comprobantes existentes",
    { $set: { proofs: [{ path: "private.pdf" }] } }
  ],
  [
    "historial ausente",
    { $unset: { trackingHistory: "" } }
  ],
  [
    "historial vacio",
    { $set: { trackingHistory: [] } }
  ],
  [
    "comprobantes ausentes",
    { $unset: { proofs: "" } }
  ],
  [
    "fecha de despacho existente",
    { $set: { shippedAt: dateAt(1) } }
  ]
]) {
  test("Eliminacion protege " + name, async () => {
    await rawUpdate(update);

    const before = await stored();

    await assert.rejects(
      () => remove(),
      conflict
    );

    assert.deepEqual(await stored(), before);
  });
}

// GRUPO 4: CONCURRENCIA (2)

test("Cancelacion y eliminacion concurrentes", async () => {
  const results = await Promise.allSettled([
    cancel(),
    remove()
  ]);

  const winners = results.filter(
    result =>
      result.status === "fulfilled" &&
      result.value !== null
  );

  assert.equal(winners.length, 1);

  for (const result of results) {
    if (result.status === "rejected") {
      assert(conflict(result.reason));
    }
  }

  const current = await stored();

  if (current) {
    assert.equal(current.status, S.CANCELLED);
    assert.equal(current.trackingHistory.length, 2);
    assert.equal(current.__v, 1);
  } else {
    assert.equal(
      winners[0].value.status,
      S.PENDING
    );
  }
});

test("Comprobante concurrente impide eliminacion", async () => {
  const original = Delivery.findOneAndDelete;

  let injected = false;

  try {
    Delivery.findOneAndDelete = function (...args) {
      injected = true;

      return {
        lean: async () => {
          await rawUpdate({
            $push: {
              proofs: { path: "concurrent-proof.pdf" }
            }
          });

          return original.apply(
            Delivery,
            args
          ).lean();
        }
      };
    };

    assert.equal(await remove(), null);
    assert.equal(injected, true);

    const current = await stored();

    assert(current);
    assert.equal(current.proofs.length, 1);
  } finally {
    Delivery.findOneAndDelete = original;
  }
});
