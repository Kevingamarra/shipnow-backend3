import assert from "node:assert/strict";
import mongoose from "mongoose";

import Delivery from "../../src/models/Delivery.js";
import Order from "../../src/models/Order.js";
import User from "../../src/models/User.js";

import deliveriesRepository
  from "../../src/repositories/deliveries.repository.js";
import ordersRepository
  from "../../src/repositories/orders.repository.js";
import usersRepository
  from "../../src/repositories/users.repository.js";

import {
  parsePagination
} from "../../src/utils/pagination.js";

import {
  assertTestDatabase
} from "../helpers/testDatabase.js";

describe("Rendimiento e indices de consultas", function () {
  this.timeout(15000);

  const customer = new mongoose.Types.ObjectId();
  const driver = new mongoose.Types.ObjectId();
  const order = new mongoose.Types.ObjectId();
  const deliveryIds = [];

  const trackingCode = "SN-" +
    new mongoose.Types.ObjectId()
      .toHexString()
      .slice(0, 16)
      .toUpperCase();

  before(async function () {
    await assertTestDatabase();

    await Promise.all([
      Delivery.createIndexes(),
      Order.createIndexes(),
      User.createIndexes()
    ]);

    const documents = Array.from(
      { length: 250 },
      (_, index) => {
        const _id = new mongoose.Types.ObjectId();

        deliveryIds.push(_id);

        return {
          _id,
          order,
          driver,
          status: "PENDING",
          trackingCode: index === 0
            ? trackingCode
            : "SN-" +
              _id.toHexString().slice(-16).toUpperCase(),
          createdAt: new Date(
            Date.UTC(2026, 0, 1) + index * 1000
          ),
          updatedAt: new Date(),
          proofs: [],
          trackingHistory: [],
          __v: 0
        };
      }
    );

    await Delivery.collection.insertMany(documents);
  });

  after(async function () {
    await assertTestDatabase();

    await Delivery.deleteMany({
      _id: { $in: deliveryIds }
    });
  });

  const containsStage = (node, stage) => {
    if (!node || typeof node !== "object") {
      return false;
    }

    if (node.stage === stage) {
      return true;
    }

    return Object.values(node).some(
      value => containsStage(value, stage)
    );
  };

  it("Indice parcial de tracking es unico", async function () {
    const indexes = await Delivery.collection.indexes();

    const index = indexes.find(
      item => item.name === "delivery_tracking_code_unique"
    );

    assert.ok(index);
    assert.equal(index.unique, true);
    assert.deepEqual(index.partialFilterExpression, {
      trackingCode: { $type: "string" }
    });
  });

  it("Tracking examina como maximo un documento", async function () {
    const plan = await Delivery.findOne({
      trackingCode: {
        $eq: trackingCode,
        $type: "string"
      }
    }).lean().explain("executionStats");

    assert.equal(plan.executionStats.nReturned, 1);
    assert.ok(plan.executionStats.totalDocsExamined <= 1);
    assert.ok(plan.executionStats.totalKeysExamined <= 1);

    assert.ok(
      containsStage(
        plan.queryPlanner.winningPlan,
        "IXSCAN"
      )
    );
  });

  for (const [field, value] of [
    ["status", "PENDING"],
    ["driver", driver],
    ["order", order]
  ]) {
    it("Indice compuesto de envios: " + field, async function () {
      const index = {
        [field]: 1,
        createdAt: -1,
        _id: -1
      };

      const plan = await Delivery.find({
        [field]: value
      })
        .sort({ createdAt: -1, _id: -1 })
        .limit(10)
        .hint(index)
        .lean()
        .explain("executionStats");

      assert.equal(plan.executionStats.nReturned, 10);
      assert.ok(plan.executionStats.totalDocsExamined <= 10);

      assert.ok(
        containsStage(
          plan.queryPlanner.winningPlan,
          "IXSCAN"
        )
      );

      assert.equal(
        containsStage(
          plan.queryPlanner.winningPlan,
          "SORT"
        ),
        false
      );
    });
  }

  it("Repositorio limita resultados de envios", async function () {
    const result = await deliveriesRepository.getAll(
      { order },
      { skip: 0, limit: 10 }
    );

    assert.equal(result.deliveries.length, 10);
    assert.equal(result.total, 250);
  });

  it("Listado de envios utiliza documentos lean", async function () {
    const result = await deliveriesRepository.getAll(
      { order },
      { skip: 0, limit: 10 }
    );

    for (const delivery of result.deliveries) {
      assert.equal(delivery instanceof mongoose.Document, false);
    }
  });

  it("Listado no expone historiales ni comprobantes", async function () {
    const result = await deliveriesRepository.getAll(
      { order },
      { skip: 0, limit: 10 }
    );

    for (const delivery of result.deliveries) {
      assert.equal(Object.hasOwn(delivery, "proofs"), false);
      assert.equal(Object.hasOwn(delivery, "trackingHistory"), false);
      assert.equal(Object.hasOwn(delivery, "__v"), false);
    }
  });

  it("Paginacion conserva orden y evita duplicados", async function () {
    const first = await deliveriesRepository.getAll(
      { order },
      { skip: 0, limit: 10 }
    );

    const second = await deliveriesRepository.getAll(
      { order },
      { skip: 10, limit: 10 }
    );

    const ids = [
      ...first.deliveries,
      ...second.deliveries
    ].map(item => String(item._id));

    assert.equal(new Set(ids).size, 20);
  });

  it("Tracking utiliza proyeccion reducida", async function () {
    const result =
      await deliveriesRepository.getTrackingSummaryByCode(
        trackingCode
      );

    assert.ok(result);
    assert.equal(Object.hasOwn(result, "proofs"), false);
    assert.equal(Object.hasOwn(result, "trackingHistory"), false);
    assert.equal(Object.hasOwn(result, "__v"), false);
  });

  it("Ordenes poseen indice compuesto por usuario", async function () {
    const indexes = await Order.collection.indexes();

    assert.ok(indexes.some(item =>
      item.key.user === 1 &&
      item.key.createdAt === -1 &&
      item.key._id === -1
    ));
  });

  it("Usuarios poseen indice por rol", async function () {
    const indexes = await User.collection.indexes();

    assert.ok(indexes.some(item =>
      item.key.role === 1 &&
      item.key._id === 1
    ));
  });

  it("Ordenes conservan contrato de listado vacio", async function () {
    const result = await ordersRepository.getAll(
      { user: customer },
      { skip: 0, limit: 10 }
    );

    assert.deepEqual(result.orders, []);
    assert.equal(result.total, 0);
  });

  it("Listado de usuarios excluye informacion privada", async function () {
    const result = await usersRepository.getAll(
      {},
      { skip: 0, limit: 10 }
    );

    for (const user of result.users) {
      assert.equal(Object.hasOwn(user, "password"), false);
      assert.equal(Object.hasOwn(user, "documents"), false);
    }
  });

  it("Limite de paginacion permanece en 100", function () {
    assert.equal(
      parsePagination({ limit: "100" }).limit,
      100
    );

    assert.throws(() =>
      parsePagination({ limit: "101" })
    );
  });

  it("Rechaza paginacion excesiva", function () {
    assert.throws(() =>
      parsePagination({ page: "10001" })
    );
  });
});
