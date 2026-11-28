import {
  test,
  before,
  beforeEach,
  after
} from "node:test";

import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  MongoMemoryReplSet
} from "mongodb-memory-server";

import Delivery from "../src/models/Delivery.js";

import {
  DELIVERY_STATUS as S
} from "../src/constants/index.js";

import {
  generateTrackingCode,
  generateLegacyTrackingCode
} from "../src/utils/trackingCode.js";

import migrationRepository
  from "../src/repositories/deliveryMigration.repository.js";

const DB_NAME = "shipnow_delivery_migration_test";
const TRACKING_INDEX = "delivery_tracking_code_unique";
const FORMAT = /^SN-[A-F0-9]{16}$/;
const SORT = { createdAt: -1, _id: -1 };

const order = new mongoose.Types.ObjectId();
const driver = new mongoose.Types.ObjectId();

let mongoServer;
let collection;

function legacyDocument(extra = {}) {
  const now = new Date();

  return {
    _id: new mongoose.Types.ObjectId(),
    order,
    driver,
    status: S.PENDING,
    createdAt: now,
    updatedAt: now,
    ...extra
  };
}

function trackingFilter(code) {
  return {
    trackingCode: {
      $eq: code,
      $type: "string"
    }
  };
}

function collectStages(value, result = []) {
  if (!value || typeof value !== "object") {
    return result;
  }

  if (typeof value.stage === "string") {
    result.push(value);
  }

  for (const child of Object.values(value)) {
    if (child && typeof child === "object") {
      collectStages(child, result);
    }
  }

  return result;
}

async function seedDeliveries(quantity = 1000) {
  const now = Date.now();

  const documents = Array.from(
    { length: quantity },
    (_, index) => legacyDocument({
      trackingCode: generateTrackingCode(),
      status: index % 2 === 0
        ? S.PENDING
        : S.CONFIRMED,
      createdAt: new Date(
        now - Math.floor(index / 3) * 1000
      )
    })
  );

  await collection.insertMany(documents);

  return documents;
}

async function verifyListingIndex(filter, key) {
  const indexes = await collection.indexes();

  const index = indexes.find(item =>
    JSON.stringify(item.key) ===
    JSON.stringify(key)
  );

  assert(index, "Indice compuesto inexistente");

  const result = await collection.find(filter)
    .sort(SORT)
    .hint(index.name)
    .limit(10)
    .explain("executionStats");

  const stages = collectStages(
    result.queryPlanner.winningPlan
  );

  assert(
    stages.some(stage =>
      stage.stage === "IXSCAN" &&
      stage.indexName === index.name
    )
  );

  assert(
    !stages.some(stage =>
      ["COLLSCAN", "SORT"].includes(stage.stage)
    )
  );

  assert.equal(result.executionStats.nReturned, 10);

  assert(
    result.executionStats.totalDocsExamined <= 10
  );
}

async function migrate(options = {}) {
  return migrationRepository.migrateTrackingCodes(
    options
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
    autoIndex: false,
    serverSelectionTimeoutMS: 10000
  });

  assert.equal(mongoose.connection.name, DB_NAME);
  assert.equal(mongoose.connection.host, "127.0.0.1");

  await Delivery.createIndexes();

  collection = Delivery.collection;
});

beforeEach(async () => {
  assert.equal(mongoose.connection.name, DB_NAME);
  assert.equal(mongoose.connection.host, "127.0.0.1");

  await collection.deleteMany({});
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

// Indices y optimizacion: 7 tests.

test("MongoDB conserva los cinco indices de aplicacion", async () => {
  const indexes = await collection.indexes();

  assert.equal(indexes.length, 6);

  for (const [key] of Delivery.schema.indexes()) {
    assert(
      indexes.some(index =>
        JSON.stringify(index.key) ===
        JSON.stringify(key)
      )
    );
  }

  const tracking = indexes.find(
    index => index.name === TRACKING_INDEX
  );

  assert(tracking);
  assert.equal(tracking.unique, true);

  assert.deepEqual(
    tracking.partialFilterExpression,
    { trackingCode: { $type: "string" } }
  );
});

test("Selecciona automaticamente el indice de tracking", async () => {
  const documents = await seedDeliveries();

  const result = await collection.find(
    trackingFilter(documents[500].trackingCode)
  ).explain("executionStats");

  const stages = collectStages(
    result.queryPlanner.winningPlan
  );

  assert(
    stages.some(stage =>
      stage.stage === "IXSCAN" &&
      stage.indexName === TRACKING_INDEX
    )
  );

  assert.equal(result.executionStats.nReturned, 1);
  assert.equal(result.executionStats.totalDocsExamined, 1);
  assert.equal(result.executionStats.totalKeysExamined, 1);
});

test("Reduce documentos examinados de 1000 a 1", async () => {
  const documents = await seedDeliveries();

  const filter = trackingFilter(
    documents[500].trackingCode
  );

  const indexed = await collection.find(filter)
    .explain("executionStats");

  const natural = await collection.find(filter)
    .hint({ $natural: 1 })
    .explain("executionStats");

  assert.equal(indexed.executionStats.nReturned, 1);
  assert.equal(natural.executionStats.nReturned, 1);

  assert.equal(
    indexed.executionStats.totalDocsExamined,
    1
  );

  assert.equal(
    natural.executionStats.totalDocsExamined,
    1000
  );
});

test("Utiliza el indice compuesto del listado general", async () => {
  await seedDeliveries(100);

  await verifyListingIndex({}, SORT);
});

test("Utiliza el indice compuesto de estado", async () => {
  await seedDeliveries(100);

  await verifyListingIndex(
    { status: S.PENDING },
    { status: 1, ...SORT }
  );
});

test("Utiliza el indice compuesto de repartidor", async () => {
  await seedDeliveries(100);

  await verifyListingIndex(
    { driver },
    { driver: 1, ...SORT }
  );
});

test("Utiliza el indice compuesto de pedido", async () => {
  await seedDeliveries(100);

  await verifyListingIndex(
    { order },
    { order: 1, ...SORT }
  );
});

// Migracion y compatibilidad: 8 tests.

test("Admite documentos anteriores sin codigo y con codigo nulo", async () => {
  const missing = legacyDocument();

  const nullable = legacyDocument({
    trackingCode: null
  });

  await collection.insertMany([
    missing,
    nullable
  ]);

  assert.equal(
    await collection.countDocuments({}),
    2
  );

  const stored = await Delivery.findById(
    missing._id
  );

  assert.equal(stored.trackingCode, undefined);
});

test("La simulacion es el comportamiento predeterminado", async () => {
  const document = legacyDocument();

  await collection.insertOne(document);

  const result = await migrate();

  assert.equal(result.dryRun, true);
  assert.equal(result.scanned, 1);
  assert.equal(result.planned, 1);
  assert.equal(result.updated, 0);

  const stored = await collection.findOne({
    _id: document._id
  });

  assert.deepEqual(stored, document);
});

test("Migra documentos sin codigo y con codigo nulo", async () => {
  const documents = [
    legacyDocument(),
    legacyDocument({ trackingCode: null })
  ];

  await collection.insertMany(documents);

  const result = await migrate({
    dryRun: false,
    batchSize: 1
  });

  assert.equal(result.scanned, 2);
  assert.equal(result.updated, 2);
  assert.equal(result.conflicts, 0);

  for (const document of documents) {
    const stored = await collection.findOne({
      _id: document._id
    });

    assert.equal(
      stored.trackingCode,
      generateLegacyTrackingCode(document._id)
    );
  }
});

test("Conserva codigos de seguimiento preexistentes", async () => {
  const document = legacyDocument({
    trackingCode: generateTrackingCode()
  });

  await collection.insertOne(document);

  const result = await migrate({
    dryRun: false
  });

  assert.equal(result.scanned, 0);
  assert.equal(result.updated, 0);

  const stored = await collection.findOne({
    _id: document._id
  });

  assert.deepEqual(stored, document);
});

test("La migracion conserva referencias, estado y timestamps", async () => {
  const document = legacyDocument({
    status: S.CONFIRMED,
    trackingHistory: []
  });

  await collection.insertOne(document);

  await migrate({ dryRun: false });

  const stored = await collection.findOne({
    _id: document._id
  });

  const {
    trackingCode,
    ...remaining
  } = stored;

  assert.match(trackingCode, FORMAT);
  assert.deepEqual(remaining, document);
});

test("La migracion es idempotente", async () => {
  await collection.insertOne(
    legacyDocument()
  );

  const first = await migrate({
    dryRun: false
  });

  const second = await migrate({
    dryRun: false
  });

  assert.equal(first.updated, 1);
  assert.equal(second.scanned, 0);
  assert.equal(second.updated, 0);
  assert.equal(second.conflicts, 0);
});

test("Detecta conflictos sin sobrescribir documentos", async () => {
  const pending = legacyDocument();

  const occupied = legacyDocument({
    trackingCode: generateLegacyTrackingCode(
      pending._id
    )
  });

  await collection.insertMany([
    pending,
    occupied
  ]);

  const simulation = await migrate();

  assert.equal(simulation.conflicts, 1);
  assert.equal(simulation.updated, 0);

  const result = await migrate({
    dryRun: false
  });

  assert.equal(result.conflicts, 1);
  assert.equal(result.updated, 0);

  assert.deepEqual(
    await collection.findOne({
      _id: pending._id
    }),
    pending
  );

  assert.deepEqual(
    await collection.findOne({
      _id: occupied._id
    }),
    occupied
  );
});

test("Rechaza configuraciones invalidas de migracion", async () => {
  await assert.rejects(
    migrate({ dryRun: "false" }),
    TypeError
  );

  for (const batchSize of [
    0, -1, 1.5, 1001, "10"
  ]) {
    await assert.rejects(
      migrate({ batchSize }),
      RangeError
    );
  }

  assert.equal(
    await collection.countDocuments({}),
    0
  );
});

// Concurrencia e integridad: 5 tests.

test("Cinco inserciones simultaneas permiten un solo codigo", async () => {
  const trackingCode = generateTrackingCode();

  const results = await Promise.allSettled(
    Array.from(
      { length: 5 },
      () => Delivery.create({
        order,
        driver,
        trackingCode
      })
    )
  );

  const successful = results.filter(
    result => result.status === "fulfilled"
  );

  const rejected = results.filter(
    result => result.status === "rejected"
  );

  assert.equal(successful.length, 1);
  assert.equal(rejected.length, 4);

  assert(
    rejected.every(
      result => result.reason.code === 11000
    )
  );

  assert.equal(
    await collection.countDocuments({}),
    1
  );
});

test("Dos migraciones simultaneas no sobrescriben codigos", async () => {
  const documents = Array.from(
    { length: 20 },
    () => legacyDocument()
  );

  await collection.insertMany(documents);

  const results = await Promise.all([
    migrate({
      dryRun: false,
      batchSize: 5
    }),
    migrate({
      dryRun: false,
      batchSize: 5
    })
  ]);

  assert.equal(
    results.reduce(
      (sum, result) => sum + result.updated,
      0
    ),
    20
  );

  assert.equal(
    results.reduce(
      (sum, result) => sum + result.conflicts,
      0
    ),
    0
  );

  for (const document of documents) {
    const stored = await collection.findOne({
      _id: document._id
    });

    assert.equal(
      stored.trackingCode,
      generateLegacyTrackingCode(document._id)
    );
  }
});

test("La paginacion mantiene un orden estable sin duplicados", async () => {
  await seedDeliveries(100);

  const first = await collection.find({})
    .sort(SORT)
    .limit(10)
    .toArray();

  const second = await collection.find({})
    .sort(SORT)
    .skip(10)
    .limit(10)
    .toArray();

  const repeated = await collection.find({})
    .sort(SORT)
    .limit(10)
    .toArray();

  assert.equal(first.length, 10);
  assert.equal(second.length, 10);

  assert.equal(
    new Set(
      [...first, ...second].map(
        item => item._id.toString()
      )
    ).size,
    20
  );

  assert.deepEqual(first, repeated);
});

test("El codigo persistido permanece inmutable mediante Mongoose", async () => {
  const delivery = await Delivery.create({
    order,
    driver
  });

  const original = delivery.trackingCode;

  delivery.trackingCode = generateTrackingCode();

  await delivery.save();

  const stored = await Delivery.findById(
    delivery._id
  );

  assert.equal(stored.trackingCode, original);
});

test("1021 envios conservan codigos validos y unicos", async () => {
  await seedDeliveries(1000);

  await collection.insertMany(
    Array.from(
      { length: 20 },
      () => legacyDocument()
    )
  );

  await Delivery.create({
    order,
    driver
  });

  const result = await migrate({
    dryRun: false
  });

  assert.equal(result.updated, 20);
  assert.equal(result.conflicts, 0);

  const total = await collection.countDocuments({});

  assert.equal(total, 1021);

  const codes = await collection.distinct(
    "trackingCode"
  );

  assert.equal(codes.length, total);

  assert(
    codes.every(code =>
      typeof code === "string" &&
      FORMAT.test(code)
    )
  );

  assert.equal(
    await collection.countDocuments({
      $or: [
        { trackingCode: { $exists: false } },
        { trackingCode: null }
      ]
    }),
    0
  );
});
