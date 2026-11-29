import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const configUrl = new URL(
  "../src/config/env.config.js",
  import.meta.url
).href;

const emailUrl = new URL(
  "../src/utils/email.js",
  import.meta.url
).href;

const base = {
  NODE_ENV: "development",
  PORT: "4000",
  MONGODB_URI: "mongodb://127.0.0.1:27017/shipnow_test",
  JWT_SECRET: "testing-only-secret-not-for-production",
  JWT_EXPIRES_IN: "1h",
  LOG_LEVEL: "",
  LOGS_DIR: "logs",
  UPLOADS_DIR: "uploads",
  MAIL_ENABLED: "",
  MAIL_SECURE: "",
  MAIL_HOST: "",
  MAIL_PORT: "",
  MAIL_USER: "",
  MAIL_PASS: "",
  MAIL_FROM: ""
};

const smtp = {
  MAIL_ENABLED: "true",
  MAIL_HOST: "smtp.example.com",
  MAIL_PORT: "587",
  MAIL_USER: "testing@example.com",
  MAIL_PASS: "fake-testing-password",
  MAIL_FROM: "testing@example.com"
};

const run = (overrides = {}, assertions = "") => {
  const directory = mkdtempSync(
    path.join(tmpdir(), "shipnow-config-test-")
  );

  try {
    return spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
          import assert from "node:assert/strict";
          import env from ${JSON.stringify(configUrl)};

          assert.equal(typeof env.PORT, "number");
          assert.equal(Object.isFrozen(env), true);

          ${assertions}
        `
      ],
      {
        cwd: directory,
        env: {
          ...base,
          ...overrides
        },
        encoding: "utf8",
        timeout: 10000
      }
    );
  } finally {
    rmSync(directory, {
      recursive: true,
      force: true
    });
  }
};

const accepted = (overrides, assertions = "") => {
  const result = run(overrides, assertions);

  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
};

const rejected = (variable, overrides) => {
  const result = run(overrides);

  assert.ifError(result.error);
  assert.equal(result.status, 1);

  assert.ok(
    result.stderr.includes(
      "Configuración inválida: " + variable
    ),
    result.stderr
  );

  assert.ok(
    !result.stderr.includes("fake-testing-password")
  );

  assert.ok(
    !result.stderr.includes(base.JWT_SECRET)
  );
};

const validCases = [
  ["Desarrollo", {}],
  ["Testing", { NODE_ENV: "test" }],
  ["Produccion", { NODE_ENV: "production" }],
  ["Puerto minimo", { PORT: "1" }],
  ["Puerto maximo", { PORT: "65535" }],
  ["MongoDB Atlas", {
    MONGODB_URI: "mongodb+srv://user:password@example.com/shipnow"
  }],
  ["MongoDB Replica Set", {
    MONGODB_URI: "mongodb://localhost:27017,localhost:27018/shipnow"
  }],
  ["JWT de 30 minutos", { JWT_EXPIRES_IN: "30m" }],
  ["JWT de 7 dias", { JWT_EXPIRES_IN: "7d" }],
  ["Logging personalizado", { LOG_LEVEL: "warning" }]
];

for (const [name, overrides] of validCases) {
  test("Configuracion valida: " + name, () => {
    accepted(overrides);
  });
}

const invalidCases = [
  ["Puerto vacio", "PORT", ""],
  ["Puerto cero", "PORT", "0"],
  ["Puerto negativo", "PORT", "-1"],
  ["Puerto decimal", "PORT", "4000.5"],
  ["Puerto no numerico", "PORT", "abc"],
  ["Puerto fuera de rango", "PORT", "65536"],
  ["Ambiente vacio", "NODE_ENV", ""],
  ["Ambiente desconocido", "NODE_ENV", "staging"],
  ["MongoDB vacio", "MONGODB_URI", ""],
  ["MongoDB protocolo incorrecto", "MONGODB_URI", "https://localhost"],
  ["MongoDB sin servidor", "MONGODB_URI", "mongodb://"],
  ["MongoDB con espacios", "MONGODB_URI", "mongodb://local host"],
  ["JWT vacio", "JWT_SECRET", ""],
  ["JWT espacios", "JWT_SECRET", "   "],
  ["Expiracion vacia", "JWT_EXPIRES_IN", ""],
  ["Expiracion cero", "JWT_EXPIRES_IN", "0h"],
  ["Expiracion negativa", "JWT_EXPIRES_IN", "-1h"],
  ["Expiracion invalida", "JWT_EXPIRES_IN", "abc"],
  ["Expiracion sin unidad", "JWT_EXPIRES_IN", "3600"],
  ["Logging invalido", "LOG_LEVEL", "verbose"]
];

for (const [name, variable, value] of invalidCases) {
  test("Configuracion invalida: " + name, () => {
    rejected(variable, {
      [variable]: value
    });
  });
}

test("Produccion rechaza secretos JWT debiles", () => {
  rejected("JWT_SECRET", {
    NODE_ENV: "production",
    JWT_SECRET: "short-secret"
  });
});

const validSmtpCases = [
  ["Deshabilitado por defecto", {}, false, false],
  ["Deshabilitado explicitamente", {
    ...smtp,
    MAIL_ENABLED: "false"
  }, false, false],
  ["Puerto 587", smtp, true, false],
  ["Puerto 465", {
    ...smtp,
    MAIL_PORT: "465"
  }, true, true],
  ["TLS implicito explicito", {
    ...smtp,
    MAIL_SECURE: "true"
  }, true, true],
  ["Configuracion anterior compatible", {
    ...smtp,
    MAIL_ENABLED: ""
  }, true, false]
];

for (const [
  name,
  overrides,
  enabled,
  secure
] of validSmtpCases) {
  test("SMTP valido: " + name, () => {
    accepted(
      overrides,
      `
        assert.equal(env.MAIL_ENABLED, ${enabled});
        assert.equal(env.MAIL_SECURE, ${secure});

        if (env.MAIL_ENABLED) {
          assert.equal(typeof env.MAIL_PORT, "number");
        }
      `
    );
  });
}

const invalidSmtpCases = [
  ["Booleano invalido", "MAIL_ENABLED", {
    MAIL_ENABLED: "yes"
  }],
  ["TLS invalido", "MAIL_SECURE", {
    MAIL_SECURE: "invalid"
  }],
  ["Host vacio", "MAIL_HOST", {
    ...smtp,
    MAIL_HOST: ""
  }],
  ["Host con espacios", "MAIL_HOST", {
    ...smtp,
    MAIL_HOST: "smtp invalid"
  }],
  ["Puerto vacio", "MAIL_PORT", {
    ...smtp,
    MAIL_PORT: ""
  }],
  ["Puerto cero", "MAIL_PORT", {
    ...smtp,
    MAIL_PORT: "0"
  }],
  ["Puerto fuera de rango", "MAIL_PORT", {
    ...smtp,
    MAIL_PORT: "65536"
  }],
  ["Puerto no numerico", "MAIL_PORT", {
    ...smtp,
    MAIL_PORT: "abc"
  }],
  ["Usuario vacio", "MAIL_USER", {
    ...smtp,
    MAIL_USER: ""
  }],
  ["Password vacio", "MAIL_PASS", {
    ...smtp,
    MAIL_PASS: ""
  }],
  ["Remitente vacio", "MAIL_FROM", {
    ...smtp,
    MAIL_FROM: ""
  }]
];

for (const [
  name,
  variable,
  overrides
] of invalidSmtpCases) {
  test("SMTP invalido: " + name, () => {
    rejected(variable, overrides);
  });
}

test("SMTP deshabilitado no realiza envios", () => {
  accepted(
    { MAIL_ENABLED: "false" },
    `
      const { sendTicketEmail } = await import(
        ${JSON.stringify(emailUrl)}
      );

      const result = await sendTicketEmail(
        "testing@example.com",
        {
          title: "Evento de prueba",
          date: new Date(),
          location: "Testing"
        },
        "TEST-123"
      );

      assert.deepEqual(result, {
        sent: false,
        reason: "MAIL_DISABLED"
      });
    `
  );
});

for (const environment of [
  "development",
  "test",
  "production"
]) {
  test("Logging por defecto: " + environment, () => {
    accepted(
      { NODE_ENV: environment },
      `
        assert.equal(
          env.LOG_LEVEL,
          ${JSON.stringify(
            environment === "production"
              ? "info"
              : "debug"
          )}
        );
      `
    );
  });
}

test("Configuracion de directorios externos", () => {
  accepted(
    {
      UPLOADS_DIR: "/storage/uploads",
      LOGS_DIR: "/storage/logs"
    },
    `
      assert.equal(env.UPLOADS_DIR, "/storage/uploads");
      assert.equal(env.LOGS_DIR, "/storage/logs");
    `
  );
});

for (const variable of [
  "PORT",
  "NODE_ENV",
  "MONGODB_URI",
  "JWT_SECRET",
  "JWT_EXPIRES_IN"
]) {
  test("Variable obligatoria ausente: " + variable, () => {
    rejected(variable, {
      [variable]: undefined
    });
  });
}

test("Duracion de cookie sincronizada con JWT", () => {
  accepted(
    { JWT_EXPIRES_IN: "30m" },
    `assert.equal(env.JWT_COOKIE_MAX_AGE, 1800000);`
  );
});

test("Duracion JWT maxima de 30 dias", () => {
  accepted(
    { JWT_EXPIRES_IN: "30d" },
    `assert.equal(env.JWT_COOKIE_MAX_AGE, 2592000000);`
  );
});

test("Rechaza JWT superior a 30 dias", () => {
  rejected("JWT_EXPIRES_IN", {
    JWT_EXPIRES_IN: "31d"
  });
});

test("Rechaza desbordamiento de duracion JWT", () => {
  rejected("JWT_EXPIRES_IN", {
    JWT_EXPIRES_IN: "9007199254740991w"
  });
});

test("CORS cerrado por defecto", () => {
  accepted(
    { CORS_ORIGINS: "" },
    `
      assert.deepEqual(env.CORS_ORIGINS, []);
      assert.equal(Object.isFrozen(env.CORS_ORIGINS), true);
    `
  );
});

test("CORS normaliza duplicados", () => {
  accepted(
    {
      CORS_ORIGINS:
        "https://app.example.com, https://app.example.com"
    },
    `
      assert.deepEqual(
        env.CORS_ORIGINS,
        ["https://app.example.com"]
      );
    `
  );
});

test("CORS admite localhost en desarrollo", () => {
  accepted(
    {
      CORS_ORIGINS: "http://localhost:5173"
    },
    `
      assert.deepEqual(
        env.CORS_ORIGINS,
        ["http://localhost:5173"]
      );
    `
  );
});

for (const origin of [
  "*",
  "null",
  "ftp://example.com",
  "https://example.com/path",
  "https://example.com?token=1",
  "https://user:pass@example.com",
  "https://example.com#fragment",
  "https://example.com/"
]) {
  test("CORS rechaza origen invalido: " + origin, () => {
    rejected("CORS_ORIGINS", {
      CORS_ORIGINS: origin
    });
  });
}

test("CORS de produccion requiere HTTPS", () => {
  rejected("CORS_ORIGINS", {
    NODE_ENV: "production",
    CORS_ORIGINS: "http://example.com"
  });
});

test("CORS de produccion admite HTTPS", () => {
  accepted(
    {
      NODE_ENV: "production",
      CORS_ORIGINS: "https://app.example.com"
    },
    `
      assert.deepEqual(
        env.CORS_ORIGINS,
        ["https://app.example.com"]
      );
    `
  );
});
