#!/usr/bin/env bash

set -e
set -o pipefail

cd "$(dirname "$0")/.."

PROJECT="shipnow-validation-$(date +%s)-$$"
TEMP="$(mktemp -d)"
ENV_FILE="$TEMP/compose.env"
IMAGE="$PROJECT:runtime"

STARTED=0
CHECKS=0

cleanup() {
  local result=$?

  trap - EXIT
  set +e

  if [ "$STARTED" = "1" ]; then
    if [ "$result" -ne 0 ]; then
      echo "ERROR: validacion de infraestructura interrumpida"
      compose ps -a
      compose logs --tail=30 api mongo-init
    fi

    compose down --volumes --remove-orphans

    if [ "$?" -ne 0 ]; then
      echo "ERROR: no se pudo limpiar el proyecto $PROJECT"
      result=1
    fi

    if docker image inspect "$IMAGE" >/dev/null 2>&1; then
      docker image rm "$IMAGE" >/dev/null || result=1
    fi
  fi

  rm -rf "$TEMP"

  exit "$result"
}

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

compose() {
  docker compose \
    --project-name "$PROJECT" \
    --env-file "$ENV_FILE" \
    -f docker-compose.yml \
    "$@"
}

ok() {
  CHECKS=$((CHECKS + 1))
  echo "OK [$CHECKS]: $*"
}

command -v docker >/dev/null
command -v node >/dev/null
docker info >/dev/null

# Use a random free local port.
PORT="$(node --input-type=module <<'JS'
import net from "node:net";

const server = net.createServer();

server.listen(0, "127.0.0.1", () => {
  console.log(server.address().port);
  server.close();
});
JS
)"

SECRET="$(node -e \
  'console.log(require("node:crypto").randomBytes(48).toString("hex"))')"

umask 077

cat > "$ENV_FILE" <<VARS
JWT_SECRET=$SECRET
JWT_EXPIRES_IN=1h
CORS_ORIGINS=
SHIPNOW_HOST_PORT=$PORT
SHIPNOW_IMAGE=$IMAGE
SWAGGER_ENABLED=false
VARS

# Prevent inherited shell variables from overriding test settings.
unset JWT_SECRET JWT_EXPIRES_IN CORS_ORIGINS
unset SHIPNOW_HOST_PORT SHIPNOW_IMAGE SWAGGER_ENABLED
unset COMPOSE_PROJECT_NAME COMPOSE_FILE

umask 022

URL="http://127.0.0.1:$PORT"

echo "Proyecto aislado: $PROJECT"
echo "Puerto temporal: $PORT"

compose config --format json > "$TEMP/compose.json"

node - "$TEMP/compose.json" "$PROJECT" <<'JS'
const fs = require("node:fs");
const assert = require("node:assert/strict");

const config = JSON.parse(
  fs.readFileSync(process.argv[2], "utf8")
);

const project = process.argv[3];
const api = config.services.api;
const mongo = config.services.mongo;

assert.equal(config.name, project);
assert.equal(api.environment.NODE_ENV, "production");
assert.equal(api.environment.MOCKS_ENABLED, "false");
assert.equal(api.environment.LOGGER_TEST_ENABLED, "false");
assert.equal(api.environment.SWAGGER_ENABLED, "false");
assert.equal(api.environment.CORS_ORIGINS, "");

assert.match(
  api.environment.MONGODB_URI,
  /^mongodb:\/\/mongo:27017\/shipnow_compose\?replicaSet=rs0$/
);

assert.equal(
  api.depends_on.mongo.condition,
  "service_healthy"
);

assert.equal(
  api.depends_on["mongo-init"].condition,
  "service_completed_successfully"
);

assert.equal(api.read_only, true);
assert.ok(api.cap_drop.includes("ALL"));
assert.ok(api.security_opt.includes("no-new-privileges:true"));

assert.equal(config.networks.database.internal, true);
assert.ok(!mongo.ports?.length);
assert.equal(api.ports[0].host_ip, "127.0.0.1");

for (const name of [
  "mongo_data", "uploads_data", "logs_data"
]) {
  assert.ok(config.volumes[name]);
  assert.ok(!config.volumes[name].external);
  assert.ok(
    config.volumes[name].name.startsWith(project + "_")
  );
}
JS

ok "Configuracion Compose, aislamiento y dependencias"

STARTED=1

echo "Construyendo imagen de produccion..."

if ! compose build api > "$TEMP/build.log" 2>&1; then
  tail -100 "$TEMP/build.log"
  exit 1
fi

ok "Imagen multi-stage construida"

docker image inspect "$IMAGE" \
  --format 'Imagen: {{.Size}} bytes; usuario: {{.Config.User}}'

test "$(docker image inspect "$IMAGE" \
  --format '{{.Config.User}}')" = "node"

ok "Usuario de imagen sin privilegios"

echo "Iniciando MongoDB, Replica Set y API..."

if ! compose up -d > "$TEMP/up.log" 2>&1; then
  tail -100 "$TEMP/up.log"
  exit 1
fi

wait_api() {
  local attempt

  for attempt in $(seq 1 90); do
    if curl --fail --silent --max-time 3 \
      "$URL/api/health" > "$TEMP/health.json"; then

      local cid
      cid="$(compose ps -q api)"

      if [ "$(docker inspect "$cid" \
        --format '{{.State.Health.Status}}')" = "healthy" ]; then
        return 0
      fi
    fi

    sleep 2
  done

  echo "ERROR: API no alcanzo estado healthy"
  return 1
}

wait_api

ok "API healthy"

MONGO_ID="$(compose ps -q mongo)"
API_ID="$(compose ps -q api)"
INIT_ID="$(compose ps -a -q mongo-init)"

test "$(docker inspect "$MONGO_ID" \
  --format '{{.State.Health.Status}}')" = "healthy"

ok "MongoDB healthy"

test "$(docker inspect "$INIT_ID" \
  --format '{{.State.ExitCode}}')" = "0"

test "$(docker inspect "$INIT_ID" \
  --format '{{.State.Status}}')" = "exited"

ok "Inicializacion Replica Set completada"

compose exec -T mongo mongosh --quiet \
  'mongodb://127.0.0.1:27017/admin?directConnection=true' \
  --eval 'quit(db.hello().isWritablePrimary ? 0 : 1)'

ok "MongoDB PRIMARY disponible"

test "$(docker inspect "$API_ID" \
  --format '{{.HostConfig.ReadonlyRootfs}}')" = "true"

ok "Filesystem raiz de solo lectura"

compose exec -T api node --input-type=module <<'JS'
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire("/app/package.json");

assert.notEqual(process.getuid(), 0);
assert.equal(process.env.NODE_ENV, "production");

for (const path of [
  "/app/.env",
  "/app/.git",
  "/app/tests",
  "/app/coverage"
]) {
  assert.equal(fs.existsSync(path), false, path);
}

for (const name of [
  "mocha",
  "supertest",
  "mongodb-memory-server"
]) {
  assert.throws(
    () => require.resolve(name),
    { code: "MODULE_NOT_FOUND" }
  );
}

assert.ok(require.resolve("express"));
assert.ok(require.resolve("mongoose"));
assert.ok(require.resolve("bcrypt"));

for (const path of [
  "/app/src",
  "/app/node_modules"
]) {
  assert.throws(
    () => fs.writeFileSync(path + "/validation.tmp", "test")
  );
}

const status = fs.readFileSync(
  "/proc/self/status", "utf8"
);

assert.match(status, /^CapEff:\s+0+$/m);
assert.match(status, /^NoNewPrivs:\s+1$/m);
JS

ok "Usuario, dependencias, permisos y aislamiento de imagen"

compose exec -T api node --input-type=module <<'JS'
import assert from "node:assert/strict";
import fs from "node:fs";

for (const folder of [
  "/app/uploads/users",
  "/app/uploads/orders",
  "/app/uploads/deliveries",
  "/app/logs"
]) {
  assert.ok(fs.statSync(folder).isDirectory());

  fs.writeFileSync(
    folder + "/infrastructure-validation.txt",
    "shipnow-persistence-ok"
  );
}
JS

ok "Escritura limitada a almacenamiento persistente"

node --input-type=module - "$URL" <<'JS'
import assert from "node:assert/strict";

const base = process.argv[2];

const health = await fetch(base + "/api/health");

assert.equal(health.status, 200);
assert.equal(health.headers.get("x-powered-by"), null);
assert.equal(
  health.headers.get("x-content-type-options"),
  "nosniff"
);

for (const path of [
  "/api/mocks/users",
  "/api/mocks/drivers",
  "/api/mocks/orders",
  "/api/mocks/deliveries",
  "/api/logger/test",
  "/api/docs/",
  "/api/docs/openapi.json"
]) {
  const response = await fetch(base + path);

  assert.equal(response.status, 404, path);
}

const seed = await fetch(base + "/api/mocks/seed", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ count: 1 })
});

assert.equal(seed.status, 404);

const protectedResponse = await fetch(
  base + "/api/deliveries"
);

assert.equal(protectedResponse.status, 401);

const forbiddenOrigin = await fetch(
  base + "/api/sessions/logout",
  {
    method: "POST",
    headers: { Origin: "https://untrusted.invalid" }
  }
);

assert.equal(forbiddenOrigin.status, 403);
JS

ok "Politicas HTTP y endpoints internos en produccion"

echo "Validando transacciones reales..."

compose exec -T api node --input-type=module <<'JS'
import assert from "node:assert/strict";
import mongoose from "mongoose";

await mongoose.connect(process.env.MONGODB_URI);

const collection = mongoose.connection.db.collection(
  "infrastructure_validation"
);

await collection.insertOne({
  _id: "persistent-marker",
  value: "shipnow-persistence-ok"
});

const session = await mongoose.startSession();

try {
  await session.withTransaction(async () => {
    await collection.insertOne(
      { _id: "committed-transaction", value: 1 },
      { session }
    );

    await collection.insertOne(
      { _id: "committed-transaction-2", value: 2 },
      { session }
    );
  });

  assert.ok(await collection.findOne({
    _id: "committed-transaction"
  }));

  assert.ok(await collection.findOne({
    _id: "committed-transaction-2"
  }));

  await assert.rejects(
    session.withTransaction(async () => {
      await collection.insertOne(
        { _id: "aborted-transaction" },
        { session }
      );

      throw new Error("intentional-rollback");
    }),
    /intentional-rollback/
  );

  assert.equal(
    await collection.findOne({
      _id: "aborted-transaction"
    }),
    null
  );
} finally {
  await session.endSession();
  await mongoose.disconnect();
}
JS

ok "Transacciones MongoDB: commit y rollback"

echo "Validando persistencia tras recrear contenedores..."

# Remove containers, preserving named volumes.
compose down > "$TEMP/recreate-down.log" 2>&1

if ! compose up -d --no-build > "$TEMP/recreate-up.log" 2>&1; then
  tail -100 "$TEMP/recreate-up.log"
  exit 1
fi

wait_api

ok "Reinicio completo con Replica Set existente"

compose exec -T api node --input-type=module <<'JS'
import assert from "node:assert/strict";
import fs from "node:fs";
import mongoose from "mongoose";

await mongoose.connect(process.env.MONGODB_URI);

try {
  const collection = mongoose.connection.db.collection(
    "infrastructure_validation"
  );

  const marker = await collection.findOne({
    _id: "persistent-marker"
  });

  assert.equal(marker.value, "shipnow-persistence-ok");

  assert.ok(await collection.findOne({
    _id: "committed-transaction"
  }));

  assert.equal(
    await collection.findOne({
      _id: "aborted-transaction"
    }),
    null
  );
} finally {
  await mongoose.disconnect();
}

for (const folder of [
  "/app/uploads/users",
  "/app/uploads/orders",
  "/app/uploads/deliveries",
  "/app/logs"
]) {
  assert.equal(
    fs.readFileSync(
      folder + "/infrastructure-validation.txt",
      "utf8"
    ),
    "shipnow-persistence-ok"
  );
}
JS

ok "Persistencia MongoDB, uploads y logs"

echo "Validando perdida temporal de MongoDB..."

compose stop mongo > "$TEMP/mongo-stop.log" 2>&1

UNAVAILABLE=0

for attempt in $(seq 1 30); do
  STATUS="$(curl --silent --max-time 5 \
    -o /dev/null -w '%{http_code}' \
    "$URL/api/health" || true)"

  if [ "$STATUS" = "503" ]; then
    UNAVAILABLE=1
    break
  fi

  sleep 2
done

test "$UNAVAILABLE" = "1"

ok "Health endpoint detecta MongoDB no disponible"

compose start mongo > "$TEMP/mongo-start.log" 2>&1

wait_api

ok "API recuperada tras restaurar MongoDB"

echo "Eliminando exclusivamente infraestructura temporal..."

compose down --volumes --remove-orphans \
  > "$TEMP/cleanup.log" 2>&1

test -z "$(docker ps -aq \
  --filter "label=com.docker.compose.project=$PROJECT")"

test -z "$(docker volume ls -q \
  --filter "label=com.docker.compose.project=$PROJECT")"

test -z "$(docker network ls -q \
  --filter "label=com.docker.compose.project=$PROJECT")"

docker image rm "$IMAGE" >/dev/null

STARTED=0

ok "Contenedores, volumenes, redes e imagen temporal eliminados"

echo ""
echo "========================================"
echo "INFRAESTRUCTURA: $CHECKS/$CHECKS VALIDACIONES"
echo "========================================"
