import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);

const configUrl = new URL(
  "../src/config/env.config.js",
  import.meta.url
).href;

const appUrl = new URL(
  "../src/app.js",
  import.meta.url
).href;

const loggerUrl = new URL(
  "../src/utils/logger.js",
  import.meta.url
).href;

const swaggerUrl = new URL(
  "../src/config/swagger.config.js",
  import.meta.url
).href;

const supertestUrl = pathToFileURL(
  require.resolve("supertest")
).href;

const runIsolated = (code, overrides = {}, inspect) => {
  const temporary = fs.mkdtempSync(
    path.join(tmpdir(), "shipnow-security-")
  );

  const logsDirectory = path.join(
    temporary,
    "logs"
  );

  const secret = randomBytes(32).toString("hex");

  try {
    const result = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", code],
      {
        cwd: temporary,
        env: {
          PATH: process.env.PATH || "",
          HOME: process.env.HOME || temporary,
          NODE_ENV: "development",
          PORT: "4001",
          MONGODB_URI:
            "mongodb://127.0.0.1:27017/shipnow_security_test",
          JWT_SECRET: secret,
          JWT_EXPIRES_IN: "1h",
          LOG_LEVEL: "debug",
          LOGS_DIR: logsDirectory,
          UPLOADS_DIR: path.join(temporary, "uploads"),
          MAIL_ENABLED: "false",
          MAIL_SECURE: "false",
          MAIL_HOST: "",
          MAIL_PORT: "",
          MAIL_USER: "",
          MAIL_PASS: "",
          MAIL_FROM: "",
          ...overrides
        },
        encoding: "utf8",
        timeout: 20000
      }
    );

    assert.ifError(result.error);

    assert.ok(!result.stdout.includes(secret));
    assert.ok(!result.stderr.includes(secret));

    return inspect(result, logsDirectory);

  } finally {
    fs.rmSync(temporary, {
      recursive: true,
      force: true
    });

    assert.equal(
      fs.existsSync(temporary),
      false
    );
  }
};

const assertSuccess = result => {
  assert.equal(
    result.status,
    0,
    result.stderr + "\n" + result.stdout
  );
};

const configCode = `
  import env from ${JSON.stringify(configUrl)};

  console.log(JSON.stringify({
    mocks: env.MOCKS_ENABLED,
    logger: env.LOGGER_TEST_ENABLED,
    swagger: env.SWAGGER_ENABLED,
    frozen: Object.isFrozen(env)
  }));
`;

const configurations = [
  [
    "development por defecto",
    { NODE_ENV: "development" },
    [true, true, true]
  ],
  [
    "test por defecto",
    { NODE_ENV: "test" },
    [true, true, true]
  ],
  [
    "production por defecto",
    { NODE_ENV: "production" },
    [false, false, false]
  ],
  [
    "production con Swagger habilitado",
    {
      NODE_ENV: "production",
      SWAGGER_ENABLED: "true"
    },
    [false, false, true]
  ],
  [
    "production con Swagger deshabilitado",
    {
      NODE_ENV: "production",
      SWAGGER_ENABLED: "false"
    },
    [false, false, false]
  ],
  [
    "development sin Swagger",
    {
      NODE_ENV: "development",
      SWAGGER_ENABLED: "false"
    },
    [true, true, false]
  ],
  [
    "test sin Swagger",
    {
      NODE_ENV: "test",
      SWAGGER_ENABLED: "false"
    },
    [true, true, false]
  ],
  [
    "production no permite habilitar mocks ni logger",
    {
      NODE_ENV: "production",
      MOCKS_ENABLED: "true",
      LOGGER_TEST_ENABLED: "true"
    },
    [false, false, false]
  ],
  [
    "production con Swagger vacio",
    {
      NODE_ENV: "production",
      SWAGGER_ENABLED: ""
    },
    [false, false, false]
  ],
  [
    "development con Swagger vacio",
    {
      NODE_ENV: "development",
      SWAGGER_ENABLED: ""
    },
    [true, true, true]
  ]
];

for (const [name, overrides, expected] of configurations) {
  test("Politica de configuracion: " + name, () => {
    runIsolated(configCode, overrides, result => {
      assertSuccess(result);

      const actual = JSON.parse(
        result.stdout.trim()
      );

      assert.deepEqual(
        [actual.mocks, actual.logger, actual.swagger],
        expected
      );

      assert.equal(actual.frozen, true);
    });
  });
}

for (const value of ["yes", "1", "0", "invalid", "TRUE"]) {
  test("Swagger rechaza valor invalido: " + value, () => {
    runIsolated(
      configCode,
      { SWAGGER_ENABLED: value },
      result => {
        assert.equal(result.status, 1);

        assert.ok(
          result.stderr.includes(
            "Configuración inválida: SWAGGER_ENABLED"
          )
        );
      }
    );
  });
}

const httpCode = `
  import assert from "node:assert/strict";
  import app from ${JSON.stringify(appUrl)};
  import request from ${JSON.stringify(supertestUrl)};
  import originalSpec from ${JSON.stringify(swaggerUrl)};

  const api = request(app);

  const production =
    process.env.NODE_ENV === "production";

  const swaggerEnabled =
    process.env.EXPECT_SWAGGER === "true";

  for (const resource of [
    "users",
    "drivers",
    "orders",
    "deliveries"
  ]) {
    const response = await api
      .get("/api/mocks/" + resource)
      .query({ qty: 1 });

    assert.equal(
      response.status,
      production ? 404 : 200
    );

    if (production) {
      assert.equal(
        response.body.code,
        "RESOURCE_NOT_FOUND"
      );
    } else {
      assert.equal(response.body.status, "success");
      assert.equal(response.body.payload.length, 1);

      if (["users", "drivers"].includes(resource)) {
        assert.ok(
          !Object.hasOwn(
            response.body.payload[0],
            "password"
          )
        );
      }
    }
  }

  const seed = await api
    .post("/api/mocks/seed")
    .query({ qty: 0 });

  assert.equal(
    seed.status,
    production ? 404 : 400
  );

  const logger = await api.get("/api/logger/test");

  assert.equal(
    logger.status,
    production ? 404 : 200
  );

  if (production) {
    assert.equal(
      logger.body.code,
      "RESOURCE_NOT_FOUND"
    );

    assert.ok(
      !Object.hasOwn(logger.body, "levels")
    );
  } else {
    assert.deepEqual(logger.body.levels, [
      "debug",
      "http",
      "info",
      "warning",
      "error",
      "fatal"
    ]);
  }

  for (const route of [
    "/api/docs/",
    "/api/docs/swagger-ui.css",
    "/api/docs/swagger-ui-bundle.js",
    "/api/docs/swagger-ui-init.js"
  ]) {
    const response = await api.get(route);

    assert.equal(
      response.status,
      swaggerEnabled ? 200 : 404
    );
  }

  const jsonSpec = await api.get(
    "/api/docs/openapi.json"
  );

  assert.equal(
    jsonSpec.status,
    swaggerEnabled ? 200 : 404
  );

  if (swaggerEnabled) {
    assert.equal(jsonSpec.body.openapi, "3.0.3");

    assert.ok(
      jsonSpec.body.paths["/api/deliveries/{id}/proof"]
    );

    assert.equal(
      Boolean(jsonSpec.body.paths["/api/mocks/seed"]),
      !production
    );

    assert.equal(
      Boolean(jsonSpec.body.paths["/api/logger/test"]),
      !production
    );
  }

  const init = await api.get(
    "/api/docs/swagger-ui-init.js"
  );

  if (swaggerEnabled) {
    assert.ok(init.text.includes("/api/health"));

    assert.equal(
      init.text.includes("/api/mocks/seed"),
      !production
    );

    assert.equal(
      init.text.includes("/api/logger/test"),
      !production
    );

    if (production) {
      assert.ok(!init.text.includes("/api/mocks/"));
      assert.ok(!init.text.includes("/api/logger/"));
    }
  } else {
    assert.ok(!init.text.includes("swaggerDoc"));
  }

  assert.ok(originalSpec.paths["/api/mocks/seed"]);
  assert.ok(originalSpec.paths["/api/logger/test"]);
  assert.ok(originalSpec.paths["/api/health"]);

  const health = await api.get("/api/health");

  assert.equal(health.status, 503);
  assert.equal(health.body.status, "degraded");

  assert.equal(
    health.body.environment,
    process.env.NODE_ENV
  );

  assert.equal(
    health.headers["cache-control"],
    "no-store"
  );
`;

const httpScenarios = [
  ["development por defecto", "development", undefined, true],
  ["test por defecto", "test", undefined, true],
  ["production por defecto", "production", undefined, false],
  ["production con Swagger", "production", "true", true],
  ["production sin Swagger", "production", "false", false],
  ["development sin Swagger", "development", "false", false],
  ["test sin Swagger", "test", "false", false]
];

for (const [name, environment, swagger, expected] of httpScenarios) {
  test("Politica HTTP: " + name, () => {
    const overrides = {
      NODE_ENV: environment,
      EXPECT_SWAGGER: String(expected),
      MOCKS_ENABLED: "true",
      LOGGER_TEST_ENABLED: "true"
    };

    if (swagger !== undefined) {
      overrides.SWAGGER_ENABLED = swagger;
    }

    runIsolated(
      httpCode,
      overrides,
      assertSuccess
    );
  });
}

const readLogs = directory =>
  fs.readdirSync(directory)
    .filter(file => file.endsWith(".log"))
    .map(file =>
      fs.readFileSync(
        path.join(directory, file),
        "utf8"
      )
    )
    .join("\n");

const loggerImports = `
  import assert from "node:assert/strict";
  import app from ${JSON.stringify(appUrl)};
  import logger from ${JSON.stringify(loggerUrl)};
  import request from ${JSON.stringify(supertestUrl)};

  const api = request(app);
`;

const flushLogger = `
  await new Promise((resolve, reject) => {
    logger.once("finish", resolve);
    logger.once("error", reject);
    logger.end();
  });
`;

test("Privacidad: los logs excluyen parametros de consulta", () => {
  const marker =
    "PRIVATE_QUERY_" +
    randomBytes(12).toString("hex");

  const code = loggerImports + `
    for (const route of [
      "/api/mocks/users",
      "/api/logger/test",
      "/api/docs/",
      "/api/inexistente",
      "/api/health"
    ]) {
      const response = await api
        .get(route)
        .query({
          token: process.env.PRIVACY_MARKER
        });

      assert.equal(
        response.status,
        route === "/api/health" ? 503 : 404
      );

      assert.ok(
        !JSON.stringify(response.body)
          .includes(process.env.PRIVACY_MARKER)
      );
    }
  ` + flushLogger;

  runIsolated(
    code,
    {
      NODE_ENV: "production",
      SWAGGER_ENABLED: "false",
      PRIVACY_MARKER: marker
    },
    (result, directory) => {
      assertSuccess(result);

      const logs = readLogs(directory);

      assert.ok(!result.stdout.includes(marker));
      assert.ok(!result.stderr.includes(marker));
      assert.ok(!logs.includes(marker));

      assert.ok(logs.includes("Solicitud rechazada"));
      assert.ok(logs.includes("Solicitud HTTP procesada"));

      for (const route of [
        "/api/mocks/users",
        "/api/logger/test",
        "/api/docs/",
        "/api/inexistente",
        "/api/health"
      ]) {
        assert.ok(logs.includes(route));
      }
    }
  );
});

test("Produccion conserva logging normal sin registros artificiales", () => {
  const code = loggerImports + `
    const response = await api.get("/api/logger/test");

    assert.equal(response.status, 404);

    logger.info("SHIPNOW_NORMAL_LOGGING_VALIDATION");
  ` + flushLogger;

  runIsolated(
    code,
    {
      NODE_ENV: "production",
      LOGGER_TEST_ENABLED: "true"
    },
    (result, directory) => {
      assertSuccess(result);

      const logs = readLogs(directory);

      assert.ok(
        logs.includes(
          "SHIPNOW_NORMAL_LOGGING_VALIDATION"
        )
      );

      assert.ok(
        !logs.includes("Prueba del logger:")
      );
    }
  );
});
