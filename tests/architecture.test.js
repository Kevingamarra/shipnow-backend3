import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(
  new URL("../src/", import.meta.url)
);

const read = (file) =>
  fs.readFileSync(path.join(root, file), "utf8");

function listJavaScript(directory) {
  const absolute = path.join(root, directory);

  return fs.readdirSync(absolute, {
    withFileTypes: true
  }).flatMap(entry => {
    const relative = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      return listJavaScript(relative);
    }

    return entry.isFile() && entry.name.endsWith(".js")
      ? [relative]
      : [];
  });
}

function assertLayer(directory, forbidden) {
  const files = listJavaScript(directory);

  assert(files.length > 0, `Capa vacia: ${directory}`);

  const violations = files.filter(
    file => forbidden.test(read(file))
  );

  assert.deepEqual(
    violations,
    [],
    `Dependencias prohibidas en ${directory}`
  );
}

const mongooseImport =
  /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["']mongoose(?:\/[^"']*)?["']/;

const modelImport =
  /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["'][^"']*\/models\/[^"']+["']/;

const repositoryImport =
  /(?:from\s*|import\s*\(?\s*|require\s*\(\s*)["'][^"']*\/repositories\/[^"']+["']/;

test("Routers sin dependencia de Mongoose", () => {
  assertLayer("routes", mongooseImport);
});

test("Routers sin acceso directo a modelos", () => {
  assertLayer("routes", modelImport);
});

test("Routers sin acceso directo a repositories", () => {
  assertLayer("routes", repositoryImport);
});

test("Controllers sin dependencia de Mongoose", () => {
  assertLayer("controllers", mongooseImport);
});

test("Controllers sin acceso directo a modelos", () => {
  assertLayer("controllers", modelImport);
});

test("Controllers sin acceso directo a repositories", () => {
  assertLayer("controllers", repositoryImport);
});

test("Services sin acceso directo a modelos", () => {
  assertLayer("services", modelImport);
});

test("Services sin administracion de transacciones", () => {
  assertLayer(
    "services",
    /\.(?:startSession|withTransaction|endSession|startTransaction|commitTransaction|abortTransaction)\s*\(/
  );
});

test("Health controller delega al service", () => {
  const source = read("controllers/health.controller.js");

  assert.match(source, /healthService\.getHealth\s*\(/);
});

test("Health service delega al repository", () => {
  const source = read("services/health.service.js");

  assert.match(
    source,
    /healthRepository\.isDatabaseConnected\s*\(/
  );

  assert.doesNotMatch(source, mongooseImport);
});

test("Logger router delega al controller", () => {
  const source = read("routes/loggerRoutes.js");

  assert.match(source, /controllers\/logger\.controller\.js/);
  assert.match(source, /router\.get\([^,]+,\s*testLogger\s*\)/);
  assert.doesNotMatch(source, /utils\/logger\.js/);
});

test("Logger controller delega al service", () => {
  const source = read("controllers/logger.controller.js");

  assert.match(source, /loggerService\.runTest\s*\(/);
});

test("Passport delega autenticacion al service", () => {
  const source = read("config/passport.config.js");

  assert.doesNotMatch(source, repositoryImport);
  assert.doesNotMatch(source, modelImport);

  for (const method of [
    "register",
    "login",
    "getCurrentUser"
  ]) {
    assert(source.includes(`sessionsService.${method}(`));
  }
});

test("Mocks controller delega generacion al service", () => {
  const source = read("controllers/mocks.controller.js");

  assert.match(
    source,
    /mocksService\.generateStandaloneOrders\s*\(/
  );

  assert.match(
    source,
    /mocksService\.generateStandaloneDeliveries\s*\(/
  );

  assert.doesNotMatch(source, /Types\.ObjectId/);
});

test("Repository administra transacciones de mocks", () => {
  const repository = read("repositories/mocks.repository.js");
  const service = read("services/mocks.service.js");

  assert.match(repository, /mongoose\.startSession\s*\(/);
  assert.match(repository, /session\.withTransaction\s*\(/);
  assert.match(
    repository,
    /finally\s*\{\s*await session\.endSession\s*\(/
  );

  assert.match(
    service,
    /mocksRepository\.runInTransaction\s*\(/
  );

  assert.doesNotMatch(service, mongooseImport);
});
