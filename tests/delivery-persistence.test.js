import {
  test,
  before,
  after
} from "node:test";

import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  MongoMemoryReplSet
} from "mongodb-memory-server";

import User from "../src/models/User.js";
import Order from "../src/models/Order.js";
import Delivery from "../src/models/Delivery.js";

import {
  ROLES,
  ORDER_STATUS,
  DELIVERY_STATUS as S
} from "../src/constants/index.js";

import references
  from "../src/services/deliveryReferences.service.js";

import {
  createTrackingEvent,
  validateTrackingHistory
} from "../src/utils/trackingValidation.js";

import {
  validateDeliveryDates
} from "../src/utils/deliveryValidation.js";

const DB_NAME = "shipnow_delivery_persistence_test";

let mongoServer;
let customer;
let driver;
let admin;
let organizer;
let pendingOrder;
let confirmedOrder;
let cancelledOrder;
let deliveredOrder;

function missingId() {
  return new mongoose.Types.ObjectId().toString();
}

function id(document) {
  return document._id.toString();
}

async function expectError(operation, status, code) {
  await assert.rejects(
    operation,
    error =>
      error.name === "CustomError" &&
      error.status === status &&
      error.code === code
  );
}

async function createUser(role, name) {
  return User.create({
    first_name: name,
    last_name: "Test",
    email: `${name.toLowerCase()}@example.test`,
    password: "isolated-test-placeholder",
    role
  });
}

async function createOrder(status) {
  return Order.create({
    user: customer._id,
    products: [],
    status,
    total: 1000
  });
}

async function createDelivery(extra = {}) {
  return Delivery.create({
    order: pendingOrder._id,
    driver: driver._id,
    ...extra
  });
}

function buildHistory(states, start) {
  return states.map((status, index) =>
    createTrackingEvent({
      status,
      previousStatus:
        index === 0 ? null : states[index - 1],
      changedBy: id(admin),
      occurredAt: new Date(
        start.getTime() + index * 1000
      )
    })
  );
}

before(async () => {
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

  assert.equal(mongoose.connection.name, DB_NAME);
  assert.equal(mongoose.connection.host, "127.0.0.1");

  await Promise.all([
    User.init(),
    Order.init(),
    Delivery.init()
  ]);

  customer = await createUser(ROLES.USER, "Customer");
  driver = await createUser(ROLES.DRIVER, "Driver");
  admin = await createUser(ROLES.ADMIN, "Admin");
  organizer = await createUser(
    ROLES.ORGANIZER,
    "Organizer"
  );

  pendingOrder = await createOrder(
    ORDER_STATUS.PENDING
  );

  confirmedOrder = await createOrder(
    ORDER_STATUS.CONFIRMED
  );

  cancelledOrder = await createOrder(
    ORDER_STATUS.CANCELLED
  );

  deliveredOrder = await createOrder(
    ORDER_STATUS.DELIVERED
  );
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

// Integridad referencial de pedidos: 5 tests.

test("Acepta un pedido pendiente persistido", async () => {
  const result = await references.validateOrder(
    id(pendingOrder)
  );

  assert.equal(id(result), id(pendingOrder));
  assert.equal(result.status, ORDER_STATUS.PENDING);
});

test("Acepta un pedido confirmado persistido", async () => {
  const result = await references.validateOrder(
    id(confirmedOrder)
  );

  assert.equal(id(result), id(confirmedOrder));
});

test("Rechaza un pedido inexistente", async () => {
  await expectError(
    references.validateOrder(missingId()),
    404,
    "ORDER_NOT_FOUND"
  );
});

test("Rechaza un pedido cancelado", async () => {
  await expectError(
    references.validateOrder(id(cancelledOrder)),
    409,
    "RESOURCE_CONFLICT"
  );
});

test("Rechaza un pedido entregado", async () => {
  await expectError(
    references.validateOrder(id(deliveredOrder)),
    409,
    "RESOURCE_CONFLICT"
  );
});

// Validacion de repartidores: 5 tests.

test("Acepta un repartidor real con rol DRIVER", async () => {
  const result = await references.validateDriver(
    id(driver)
  );

  assert.equal(id(result), id(driver));
  assert.equal(result.role, ROLES.DRIVER);
  assert.equal(result.password, undefined);
});

test("Rechaza un repartidor inexistente", async () => {
  await expectError(
    references.validateDriver(missingId()),
    404,
    "USER_NOT_FOUND"
  );
});

test("Rechaza asignar un usuario como repartidor", async () => {
  await expectError(
    references.validateDriver(id(customer)),
    400,
    "VALIDATION_ERROR"
  );
});

test("Rechaza asignar un administrador como repartidor", async () => {
  await expectError(
    references.validateDriver(id(admin)),
    400,
    "VALIDATION_ERROR"
  );
});

test("Rechaza asignar un organizador como repartidor", async () => {
  await expectError(
    references.validateDriver(id(organizer)),
    400,
    "VALIDATION_ERROR"
  );
});

// Responsables de movimientos: 4 tests.

test("Acepta un responsable existente", async () => {
  const result = await references.validateActor(
    id(admin)
  );

  assert.equal(id(result), id(admin));
  assert.equal(result.password, undefined);
});

test("Rechaza un responsable inexistente", async () => {
  await expectError(
    references.validateActor(missingId()),
    404,
    "USER_NOT_FOUND"
  );
});

test("Admite movimientos automaticos sin responsable", async () => {
  assert.equal(
    await references.validateActor(null),
    null
  );

  assert.equal(
    await references.validateActor(undefined),
    null
  );
});

test("Rechaza identificadores invalidos de responsables", async () => {
  await expectError(
    references.validateActor("INVALID"),
    400,
    "VALIDATION_ERROR"
  );
});

// Validacion conjunta de referencias: 3 tests.

test("Valida pedido, repartidor y responsable existentes", async () => {
  const result =
    await references.validateCreationReferences({
      order: id(pendingOrder),
      driver: id(driver),
      changedBy: id(admin)
    });

  assert.equal(id(result.order), id(pendingOrder));
  assert.equal(id(result.driver), id(driver));
  assert.equal(id(result.actor), id(admin));
});

test("Rechaza referencias incompletas", async () => {
  await expectError(
    references.validateCreationReferences({
      order: id(pendingOrder)
    }),
    400,
    "VALIDATION_ERROR"
  );
});

test("Rechaza referencias conjuntas con repartidor inexistente", async () => {
  await expectError(
    references.validateCreationReferences({
      order: id(pendingOrder),
      driver: missingId(),
      changedBy: id(admin)
    }),
    404,
    "USER_NOT_FOUND"
  );
});

// Persistencia de envios: 5 tests.

test("Persiste y recupera un envio nuevo", async () => {
  const delivery = await createDelivery();

  const stored = await Delivery.findById(
    delivery._id
  ).lean();

  assert(stored);
  assert.equal(stored.status, S.PENDING);
  assert.equal(
    stored.order.toString(),
    id(pendingOrder)
  );

  assert.equal(
    stored.driver.toString(),
    id(driver)
  );
});

test("Persiste un codigo de seguimiento estable", async () => {
  const delivery = await createDelivery();

  const first = await Delivery.findById(delivery._id);
  const second = await Delivery.findById(delivery._id);

  assert.match(
    first.trackingCode,
    /^SN-[A-F0-9]{16}$/
  );

  assert.equal(
    first.trackingCode,
    delivery.trackingCode
  );

  assert.equal(
    second.trackingCode,
    delivery.trackingCode
  );
});

test("MongoDB rechaza codigos de seguimiento duplicados", async () => {
  const delivery = await createDelivery();

  await assert.rejects(
    createDelivery({
      trackingCode: delivery.trackingCode
    }),
    error => error.code === 11000
  );
});

test("Persiste timestamps y fechas logisticas", async () => {
  const start = new Date();
  const estimated = new Date(
    start.getTime() + 3600000
  );

  const delivery = await createDelivery({
    createdAt: start,
    estimatedDeliveryAt: estimated
  });

  const stored = await Delivery.findById(
    delivery._id
  ).lean();

  assert(stored.createdAt instanceof Date);
  assert(stored.updatedAt instanceof Date);

  assert.equal(
    stored.estimatedDeliveryAt.getTime(),
    estimated.getTime()
  );

  assert.equal(stored.shippedAt, null);
  assert.equal(stored.deliveredAt, null);
  assert.equal(stored.cancelledAt, null);
});

test("Recupera referencias reales mediante populate", async () => {
  const delivery = await createDelivery();

  const stored = await Delivery.findById(delivery._id)
    .populate("order")
    .populate("driver", "_id role email");

  assert.equal(id(stored.order), id(pendingOrder));
  assert.equal(id(stored.driver), id(driver));
  assert.equal(stored.driver.role, ROLES.DRIVER);
  assert.equal(stored.driver.password, undefined);
});

// Persistencia del historial: 3 tests.

test("Persiste historial completo y cronologicamente coherente", async () => {
  const start = new Date(
    Date.now() - 60000
  );

  const history = buildHistory([
    S.PENDING,
    S.CONFIRMED,
    S.PREPARING,
    S.IN_TRANSIT,
    S.OUT_FOR_DELIVERY,
    S.DELIVERED
  ], start);

  const delivery = await createDelivery({
    createdAt: start,
    status: S.DELIVERED,
    shippedAt: history[3].occurredAt,
    deliveredAt: history[5].occurredAt,
    trackingHistory: history
  });

  const stored = await Delivery.findById(
    delivery._id
  );

  assert.equal(stored.trackingHistory.length, 6);

  assert.equal(
    validateTrackingHistory(
      stored.trackingHistory,
      stored.status,
      stored.createdAt
    ),
    true
  );

  assert.equal(
    stored.trackingHistory[5].changedBy.toString(),
    id(admin)
  );

  const dates = validateDeliveryDates({
    createdAt: stored.createdAt,
    shippedAt: stored.shippedAt,
    deliveredAt: stored.deliveredAt
  });

  assert(dates.deliveredAt >= dates.shippedAt);
});

test("Persiste historial con entrega fallida y reintento", async () => {
  const start = new Date(
    Date.now() - 60000
  );

  const states = [
    S.PENDING,
    S.CONFIRMED,
    S.PREPARING,
    S.IN_TRANSIT,
    S.OUT_FOR_DELIVERY,
    S.FAILED,
    S.IN_TRANSIT,
    S.OUT_FOR_DELIVERY,
    S.DELIVERED
  ];

  const history = buildHistory(states, start);

  const delivery = await createDelivery({
    createdAt: start,
    status: S.DELIVERED,
    shippedAt: history[3].occurredAt,
    deliveredAt: history[8].occurredAt,
    trackingHistory: history
  });

  const stored = await Delivery.findById(
    delivery._id
  ).lean();

  assert.deepEqual(
    stored.trackingHistory.map(event => event.status),
    states
  );

  assert.equal(
    validateTrackingHistory(
      stored.trackingHistory,
      stored.status,
      stored.createdAt
    ),
    true
  );
});

test("Rechaza persistir un historial superior al limite", async () => {
  const event = createTrackingEvent({
    status: S.PENDING
  });

  const beforeCount = await Delivery.countDocuments();

  await assert.rejects(
    createDelivery({
      trackingHistory: Array.from(
        { length: 101 },
        () => ({ ...event })
      )
    }),
    error =>
      error.name === "ValidationError" &&
      Boolean(error.errors.trackingHistory)
  );

  assert.equal(
    await Delivery.countDocuments(),
    beforeCount
  );
});
