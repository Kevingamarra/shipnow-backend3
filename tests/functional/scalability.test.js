import { describe, it, before, after } from "mocha";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import User from "../../src/models/User.js";
import Order from "../../src/models/Order.js";
import Delivery from "../../src/models/Delivery.js";
import Product from "../../src/models/Product.js";
import Event from "../../src/models/Event.js";
import Ticket from "../../src/models/Ticket.js";

import { assertTestDatabase } from "../helpers/testDatabase.js";

const expectedIndexes = [
  [User, [
    { role: 1, _id: 1 }
  ]],
  [Order, [
    { createdAt: -1, _id: -1 },
    { status: 1, createdAt: -1, _id: -1 },
    { priority: 1, createdAt: -1, _id: -1 },
    { user: 1, createdAt: -1, _id: -1 }
  ]],
  [Delivery, [
    { createdAt: -1, _id: -1 },
    { status: 1, createdAt: -1, _id: -1 },
    { driver: 1, createdAt: -1, _id: -1 },
    { order: 1, createdAt: -1, _id: -1 }
  ]],
  [Product, [
    { price: 1, _id: 1 },
    { price: -1, _id: 1 },
    { category: 1, _id: 1 },
    { category: 1, price: 1, _id: 1 },
    { category: 1, price: -1, _id: 1 }
  ]],
  [Event, [
    { date: 1, _id: 1 },
    { category: 1, date: 1, _id: 1 },
    { status: 1, date: 1, _id: 1 },
    { location: 1, date: 1, _id: 1 }
  ]],
  [Ticket, [
    { user: 1, createdAt: -1, _id: -1 },
    { event: 1, createdAt: -1, _id: -1 },
    { event: 1, status: 1 },
    { user: 1, event: 1, status: 1 }
  ]]
];

const collectStages = (value, stages = []) => {
  if (!value || typeof value !== "object") {
    return stages;
  }

  if (typeof value.stage === "string") {
    stages.push(value.stage);
  }

  for (const child of Object.values(value)) {
    if (child && typeof child === "object") {
      collectStages(child, stages);
    }
  }

  return stages;
};

describe("Modulo 8 - Indices y escalabilidad", function () {

  this.timeout(30000);

  const suffix = new mongoose.Types.ObjectId().toString();
  const category = "scalability-" + suffix;
  const otherCategory = category + "-other";
  const owner = new mongoose.Types.ObjectId();
  const otherOwner = new mongoose.Types.ObjectId();

  const productIds = [];
  const orderIds = [];

  before(async function () {
    assertTestDatabase();

    for (const [model] of expectedIndexes) {
      await model.init();
      await model.createIndexes();
    }

    const products = Array.from(
      { length: 1000 },
      (_, i) => ({
        _id: new mongoose.Types.ObjectId(),
        name: "Scalability product " + i,
        price: i + 1,
        category: i < 50 ? category : otherCategory
      })
    );

    productIds.push(...products.map(p => p._id));

    await Product.insertMany(products);

    const orders = Array.from(
      { length: 1000 },
      (_, i) => ({
        _id: new mongoose.Types.ObjectId(),
        user: i < 50 ? owner : otherOwner,
        products: [],
        status: "PENDING",
        priority: "MEDIUM",
        total: 100,
        createdAt: new Date(
          Date.UTC(2035, 0, 1) + i * 1000
        ),
        updatedAt: new Date(
          Date.UTC(2035, 0, 1) + i * 1000
        )
      })
    );

    orderIds.push(...orders.map(o => o._id));

    await Order.insertMany(orders);
  });

  after(async function () {
    assertTestDatabase();

    await Product.deleteMany({
      _id: { $in: productIds }
    });

    await Order.deleteMany({
      _id: { $in: orderIds }
    });
  });

  for (const [model, indexes] of expectedIndexes) {
    for (const key of indexes) {
      it(
        model.modelName +
        " contiene el indice " +
        JSON.stringify(key),
        async function () {

          const actual = await model.collection.indexes();

          assert.ok(
            actual.some(index =>
              JSON.stringify(index.key) ===
              JSON.stringify(key)
            ),
            "Indice faltante: " + JSON.stringify(key)
          );
        }
      );
    }
  }

  const scenarios = [
    {
      name: "Productos por categoria",
      model: Product,
      filter: { category },
      sort: { _id: 1 },
      index: { category: 1, _id: 1 }
    },
    {
      name: "Productos por categoria y precio ascendente",
      model: Product,
      filter: { category },
      sort: { price: 1, _id: 1 },
      index: { category: 1, price: 1, _id: 1 }
    },
    {
      name: "Productos por categoria y precio descendente",
      model: Product,
      filter: { category },
      sort: { price: -1, _id: 1 },
      index: { category: 1, price: -1, _id: 1 }
    },
    {
      name: "Pedidos por usuario y fecha",
      model: Order,
      filter: { user: owner },
      sort: { createdAt: -1, _id: -1 },
      index: { user: 1, createdAt: -1, _id: -1 }
    }
  ];

  for (const scenario of scenarios) {

    const query = () => scenario.model
      .find(scenario.filter)
      .sort(scenario.sort)
      .limit(10)
      .lean();

    it(
      scenario.name + " utiliza un indice sin ordenamiento bloqueante",
      async function () {

        const plan = await query()
          .hint(scenario.index)
          .explain("executionStats");

        const stages = collectStages(
          plan.queryPlanner.winningPlan
        );

        assert.ok(
          stages.includes("IXSCAN"),
          JSON.stringify(stages)
        );

        assert.ok(!stages.includes("COLLSCAN"));
        assert.ok(!stages.includes("SORT"));

        assert.equal(
          plan.executionStats.nReturned,
          10
        );
      }
    );

    it(
      scenario.name + " reduce documentos examinados",
      async function () {

        const indexed = await query()
          .hint(scenario.index)
          .explain("executionStats");

        const natural = await query()
          .hint({ $natural: 1 })
          .explain("executionStats");

        const indexedDocs =
          indexed.executionStats.totalDocsExamined;

        const naturalDocs =
          natural.executionStats.totalDocsExamined;

        assert.equal(
          indexed.executionStats.nReturned,
          10
        );

        assert.equal(
          natural.executionStats.nReturned,
          10
        );

        assert.ok(naturalDocs >= 1000);
        assert.ok(indexedDocs <= 10);

        const reduction =
          (1 - indexedDocs / naturalDocs) * 100;

        assert.ok(reduction >= 99);

        console.log(
          "    " + scenario.name +
          ": " + indexedDocs +
          " vs " + naturalDocs +
          " documentos; reduccion " +
          reduction.toFixed(2) + "%"
        );
      }
    );

    it(
      scenario.name + " conserva resultados y orden",
      async function () {

        const indexed = await query()
          .hint(scenario.index);

        const natural = await query()
          .hint({ $natural: 1 });

        assert.equal(indexed.length, 10);
        assert.equal(natural.length, 10);

        assert.deepEqual(
          indexed.map(item => item._id.toString()),
          natural.map(item => item._id.toString())
        );
      }
    );
  }
});
