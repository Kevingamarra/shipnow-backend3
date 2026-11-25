import { test } from "node:test";
import assert from "node:assert/strict";
import * as swaggerModule from "../src/config/swagger.config.js";

const spec =
  swaggerModule.default ??
  swaggerModule.swaggerSpec;

assert.ok(spec, "Especificacion Swagger no disponible");

const operation = spec.paths?.["/api/health"]?.get;
const schema = spec.components?.schemas?.HealthResponse;

test("Swagger documenta GET /api/health", () => {
  assert.ok(operation);
  assert.equal(operation.operationId, "getHealth");
  assert.ok(operation.tags.includes("Health"));

  assert.ok(
    spec.tags.some(tag => tag.name === "Health")
  );
});

test("Swagger Health permite acceso publico", () => {
  assert.deepEqual(operation.security, []);
});

test("Swagger Health documenta HTTP 200", () => {
  const response = operation.responses["200"];
  const json = response.content["application/json"];

  assert.equal(
    json.schema.$ref,
    "#/components/schemas/HealthResponse"
  );

  assert.equal(json.example.status, "ok");

  assert.equal(
    json.example.services.database,
    "connected"
  );

  assert.equal(
    response.headers["Cache-Control"].schema.example,
    "no-store"
  );
});

test("Swagger Health documenta HTTP 503", () => {
  const response = operation.responses["503"];
  const json = response.content["application/json"];

  assert.equal(
    json.schema.$ref,
    "#/components/schemas/HealthResponse"
  );

  assert.equal(json.example.status, "degraded");

  assert.equal(
    json.example.services.database,
    "unavailable"
  );

  assert.equal(
    response.headers["Cache-Control"].schema.example,
    "no-store"
  );
});

test("Swagger Health define los tipos de respuesta", () => {
  assert.ok(schema);

  assert.equal(schema.type, "object");

  assert.deepEqual(
    [...schema.required].sort(),
    [
      "status",
      "message",
      "environment",
      "uptime",
      "timestamp",
      "services"
    ].sort()
  );

  assert.deepEqual(
    schema.properties.status.enum,
    ["ok", "degraded"]
  );

  assert.deepEqual(
    schema.properties.environment.enum,
    ["development", "test", "production"]
  );

  assert.equal(
    schema.properties.uptime.type,
    "integer"
  );

  assert.equal(
    schema.properties.uptime.minimum,
    0
  );

  assert.equal(
    schema.properties.timestamp.format,
    "date-time"
  );

  assert.deepEqual(
    schema.properties.services.properties.database.enum,
    ["connected", "unavailable"]
  );
});

test("Swagger Health no documenta datos sensibles", () => {
  assert.equal(schema.additionalProperties, false);

  assert.equal(
    schema.properties.services.additionalProperties,
    false
  );

  assert.deepEqual(
    Object.keys(schema.properties).sort(),
    [...schema.required].sort()
  );

  assert.deepEqual(
    Object.keys(schema.properties.services.properties),
    ["database"]
  );

  for (const code of ["200", "503"]) {
    const example =
      operation.responses[code]
        .content["application/json"].example;

    assert.deepEqual(
      Object.keys(example).sort(),
      [...schema.required].sort()
    );

    assert.deepEqual(
      Object.keys(example.services),
      ["database"]
    );
  }
});
