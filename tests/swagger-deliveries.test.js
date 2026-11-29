import test from "node:test";
import assert from "node:assert/strict";

import spec from "../src/config/swagger.config.js";

import {
  DELIVERY_STATUS
} from "../src/constants/index.js";

import {
  DELIVERY_PROOF_STATES,
  MAX_DELIVERY_PROOFS
} from "../src/utils/deliveryProofValidation.js";

const contracts = [
  ["/api/deliveries", "get", 200, ["ADMIN"]],
  ["/api/deliveries", "post", 201, ["ADMIN"]],
  ["/api/deliveries/{id}", "get", 200,
    ["ADMIN", "DRIVER", "USER"]],
  ["/api/deliveries/{id}", "patch", 200, ["ADMIN"]],
  ["/api/deliveries/{id}", "delete", 204, ["ADMIN"]],
  ["/api/deliveries/{id}/status", "patch", 200,
    ["ADMIN", "DRIVER"]],
  ["/api/deliveries/{id}/cancel", "patch", 200,
    ["ADMIN"]],
  ["/api/deliveries/{id}/history", "get", 200,
    ["ADMIN", "DRIVER", "USER"]],
  ["/api/deliveries/tracking/{code}", "get", 200,
    ["ADMIN", "DRIVER", "USER"]],
  ["/api/deliveries/{id}/proof", "post", 201,
    ["ADMIN", "DRIVER"]]
];

for (const [route, method, success, roles] of contracts) {
  test("Contrato " + method.toUpperCase() + " " + route, () => {
    const operation = spec.paths[route]?.[method];

    assert.ok(operation);

    assert.deepEqual(
      operation.security,
      [{ cookieAuth: [] }]
    );

    assert.deepEqual(
      operation["x-allowed-roles"],
      roles
    );

    assert.ok(operation.responses[String(success)]);

    for (const code of [400, 401, 403, 500]) {
      assert.ok(operation.responses[String(code)]);
    }

    if (success === 204) {
      assert.equal(
        operation.responses["204"].content,
        undefined
      );
    }
  });
}

test("Todos los parametros de path estan declarados", () => {
  for (const [route, method] of contracts) {
    const operation = spec.paths[route][method];

    const parameters = [
      ...route.matchAll(/\{([^}]+)\}/g)
    ].map(match => match[1]);

    for (const name of parameters) {
      const parameter = operation.parameters.find(
        item => item.name === name && item.in === "path"
      );

      assert.ok(parameter);
      assert.equal(parameter.required, true);
    }
  }
});

test("Todas las referencias locales existen", () => {
  function visit(value) {
    if (!value || typeof value !== "object") return;

    if (typeof value.$ref === "string") {
      assert.ok(value.$ref.startsWith("#/"));

      const resolved = value.$ref
        .slice(2)
        .split("/")
        .map(part =>
          part.replace(/~1/g, "/").replace(/~0/g, "~")
        )
        .reduce(
          (current, key) => current?.[key],
          spec
        );

      assert.ok(
        resolved,
        "Referencia inexistente: " + value.$ref
      );
    }

    for (const child of Object.values(value)) {
      visit(child);
    }
  }

  visit(spec);
});

test("Operation IDs sin duplicados", () => {
  const ids = [];

  for (const methods of Object.values(spec.paths)) {
    for (const operation of Object.values(methods)) {
      if (operation.operationId) {
        ids.push(operation.operationId);
      }
    }
  }

  assert.equal(new Set(ids).size, ids.length);
});

test("Estados de entrega coinciden con dominio", () => {
  assert.deepEqual(
    spec.components.schemas.DeliveryTrackingSummary
      .properties.status.enum,
    Object.values(DELIVERY_STATUS)
  );
});

test("Creacion no permite campos de control", () => {
  const schema =
    spec.components.schemas.DeliveryCreateRequest;

  assert.equal(schema.additionalProperties, false);

  assert.deepEqual(
    Object.keys(schema.properties).sort(),
    ["driver", "estimatedDeliveryAt", "order"]
  );
});

test("Actualizacion no permite modificar tracking", () => {
  const schema =
    spec.components.schemas.DeliveryUpdateRequest;

  assert.equal(schema.additionalProperties, false);

  assert.deepEqual(
    Object.keys(schema.properties).sort(),
    ["driver", "estimatedDeliveryAt"]
  );
});

test("Tracking historico documenta disponibilidad", () => {
  const schema =
    spec.components.schemas.DeliveryTrackingHistory;

  assert.equal(
    schema.properties.historyAvailable.type,
    "boolean"
  );

  assert.equal(
    schema.properties.history.maxItems,
    100
  );
});

test("Tracking resumen no expone referencias privadas", () => {
  const properties =
    spec.components.schemas.DeliveryTrackingSummary
      .properties;

  for (const key of [
    "order", "driver", "proofs", "password", "__v"
  ]) {
    assert.ok(!Object.hasOwn(properties, key));
  }
});

test("Comprobantes utilizan multipart binario", () => {
  const operation =
    spec.paths["/api/deliveries/{id}/proof"].post;

  assert.ok(
    operation.requestBody.content["multipart/form-data"]
  );

  const schema =
    spec.components.schemas.DeliveryProofRequest;

  assert.deepEqual(schema.required, ["file"]);
  assert.equal(schema.properties.file.format, "binary");
  assert.equal(schema.additionalProperties, false);
  assert.ok(operation.responses["413"]);
});

test("Politica de comprobantes coincide con dominio", () => {
  const operation =
    spec.paths["/api/deliveries/{id}/proof"].post;

  for (const status of DELIVERY_PROOF_STATES) {
    assert.ok(operation.description.includes(status));
  }

  assert.equal(
    spec.components.schemas.DeliveryProofResult
      .properties.totalProofs.maximum,
    MAX_DELIVERY_PROOFS
  );

  assert.equal(
    spec.components.schemas.DeliveryProofMetadata
      .properties.size.maximum,
    5 * 1024 * 1024
  );
});

test("Seed documenta productos persistidos", () => {
  const operation =
    spec.paths["/api/mocks/seed"].post;

  const response =
    operation.responses["201"] ??
    operation.responses["200"];

  const schema =
    response.content["application/json"].schema;

  assert.ok(schema.properties.productos);
});

test("OpenAPI conserva servidor relativo", () => {
  assert.equal(spec.servers[0].url, "/");
});

test("OpenAPI conserva autenticacion por cookie", () => {
  const security =
    spec.components.securitySchemes.cookieAuth;

  assert.equal(security.type, "apiKey");
  assert.equal(security.in, "cookie");
  assert.equal(security.name, "currentUser");
});
