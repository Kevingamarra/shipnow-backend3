import test from "node:test";
import assert from "node:assert/strict";
import spec from "../src/config/swagger.config.js";

import {
  ROLES,
  ORDER_STATUS,
  DELIVERY_STATUS,
  ORDER_PRIORITY,
  EVENT_STATUS
} from "../src/constants/index.js";

const resources = {
  users: ["role"],
  orders: ["status", "priority", "user"],
  deliveries: ["status", "driver", "order"],
  products: ["category", "sort"],
  carts: [],
  events: [
    "status",
    "category",
    "location",
    "dateFrom",
    "dateTo",
    "sort"
  ]
};

for (const [resource, filters] of Object.entries(resources)) {
  test(`Swagger documenta listado de ${resource}`, () => {
    const operation = spec.paths[
      "/api/" + resource
    ]?.get;

    assert.ok(operation);

    const parameters = Object.fromEntries(
      operation.parameters.map(parameter => [
        parameter.name,
        parameter
      ])
    );

    assert.deepEqual(
      Object.keys(parameters).sort(),
      ["page", "limit", ...filters].sort()
    );

    assert.deepEqual(
      parameters.page.schema,
      {
        type: "integer",
        minimum: 1,
        maximum: 10000,
        default: 1
      }
    );

    assert.deepEqual(
      parameters.limit.schema,
      {
        type: "integer",
        minimum: 1,
        maximum: 100,
        default: 10
      }
    );

    for (const code of ["200", "400", "500"]) {
      assert.ok(operation.responses[code]);
    }

    const admin = ["users", "deliveries"].includes(resource);

    assert.deepEqual(
      operation.security,
      admin ? [{ cookieAuth: [] }] : []
    );

    if (admin) {
      assert.ok(operation.responses["401"]);
      assert.ok(operation.responses["403"]);
    }
  });
}

test("Swagger utiliza las enumeraciones reales", () => {
  for (const [resource, parameter, values] of [
    ["users", "role", ROLES],
    ["orders", "status", ORDER_STATUS],
    ["orders", "priority", ORDER_PRIORITY],
    ["deliveries", "status", DELIVERY_STATUS],
    ["events", "status", EVENT_STATUS]
  ]) {
    const operation = spec.paths[
      "/api/" + resource
    ].get;

    const filter = operation.parameters.find(
      item => item.name === parameter
    );

    assert.deepEqual(
      filter.schema.enum,
      Object.values(values)
    );
  }
});

test("Swagger conserva los contratos de paginacion", () => {
  const schemas = spec.components.schemas;

  assert.deepEqual(
    Object.keys(schemas.Pagination.properties).sort(),
    [
      "page",
      "limit",
      "total",
      "totalPages",
      "hasPrevPage",
      "hasNextPage"
    ].sort()
  );

  for (const resource of [
    "users",
    "orders",
    "deliveries",
    "carts"
  ]) {
    const schema = spec.paths[
      "/api/" + resource
    ].get.responses["200"]
      .content["application/json"].schema;

    assert.equal(
      schema.properties.pagination.$ref,
      "#/components/schemas/Pagination"
    );

    assert.equal(
      schema.properties.payload.type,
      "array"
    );
  }

  assert.ok(
    schemas.ProductListResponse.properties.payload
  );

  assert.ok(
    schemas.EventListResponse.properties.data
  );
});

test("Swagger utiliza el servidor actual", () => {
  assert.equal(spec.servers[0].url, "/");
});

test("Swagger conserva las operaciones de escritura", () => {
  assert.ok(spec.paths["/api/orders"].post);

  assert.ok(
    spec.paths["/api/orders/{id}/status"].patch
  );

  assert.ok(
    spec.paths["/api/orders/{id}/proof"].post
  );

  assert.ok(
    spec.paths["/api/users/{id}/documents"].post
  );
});
