import dotenv from "dotenv";

dotenv.config({ quiet: true });

const fail = (variable, message) => {
  throw new Error(
    "Configuración inválida: " + variable + " - " + message
  );
};

const required = (variable) => {
  const value = process.env[variable];

  if (typeof value !== "string" || !value.trim()) {
    fail(variable, "variable obligatoria");
  }

  return value;
};

const validatePort = (value, variable) => {
  if (
    !/^[0-9]+$/.test(value) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) < 1 ||
    Number(value) > 65535
  ) {
    fail(variable, "debe ser un entero entre 1 y 65535");
  }

  return Number(value);
};

const NODE_ENV = required("NODE_ENV").trim();

if (!["development", "test", "production"].includes(NODE_ENV)) {
  fail("NODE_ENV", "ambiente no permitido");
}

const PORT = validatePort(required("PORT").trim(), "PORT");

const MONGODB_URI = required("MONGODB_URI").trim();

if (
  !/^mongodb(?:\+srv)?:\/\/[^\s/]+/.test(MONGODB_URI) ||
  /\s/.test(MONGODB_URI)
) {
  fail("MONGODB_URI", "formato de conexión no permitido");
}

const JWT_SECRET = required("JWT_SECRET");

if (
  NODE_ENV === "production" &&
  Buffer.byteLength(JWT_SECRET, "utf8") < 32
) {
  fail("JWT_SECRET", "requiere al menos 32 bytes en producción");
}

const JWT_EXPIRES_IN = required("JWT_EXPIRES_IN").trim();

const expiration = JWT_EXPIRES_IN.match(
  /^([1-9][0-9]*)(s|m|h|d|w)$/
);

if (
  !expiration ||
  !Number.isSafeInteger(Number(expiration[1]))
) {
  fail("JWT_EXPIRES_IN", "usar una duración positiva como 30m, 1h o 7d");
}

const LOG_LEVEL = process.env.LOG_LEVEL?.trim() ||
  (NODE_ENV === "production" ? "info" : "debug");

const allowedLogLevels = [
  "fatal",
  "error",
  "warning",
  "info",
  "http",
  "debug"
];

if (!allowedLogLevels.includes(LOG_LEVEL)) {
  fail("LOG_LEVEL", "nivel de logging no permitido");
}

const mailVariables = [
  "MAIL_HOST",
  "MAIL_PORT",
  "MAIL_USER",
  "MAIL_PASS",
  "MAIL_FROM"
];

const mailEnabledValue = process.env.MAIL_ENABLED?.trim();

if (
  mailEnabledValue &&
  !["true", "false"].includes(mailEnabledValue)
) {
  fail("MAIL_ENABLED", "debe ser true o false");
}

const MAIL_ENABLED = mailEnabledValue
  ? mailEnabledValue === "true"
  : mailVariables.some(
      variable => Boolean(process.env[variable]?.trim())
    );

const mailSecureValue = process.env.MAIL_SECURE?.trim();

if (
  mailSecureValue &&
  !["true", "false"].includes(mailSecureValue)
) {
  fail("MAIL_SECURE", "debe ser true o false");
}

let MAIL_PORT;

if (MAIL_ENABLED) {
  for (const variable of mailVariables) {
    required(variable);
  }

  MAIL_PORT = validatePort(
    required("MAIL_PORT").trim(),
    "MAIL_PORT"
  );

  if (/\s/.test(required("MAIL_HOST").trim())) {
    fail("MAIL_HOST", "servidor SMTP no válido");
  }
}

const MAIL_SECURE = mailSecureValue
  ? mailSecureValue === "true"
  : MAIL_PORT === 465;

// Politica de endpoints internos por ambiente.
const MOCKS_ENABLED = NODE_ENV !== "production";
const LOGGER_TEST_ENABLED = NODE_ENV !== "production";

const swaggerEnabledValue =
  process.env.SWAGGER_ENABLED?.trim();

if (
  swaggerEnabledValue &&
  !["true", "false"].includes(swaggerEnabledValue)
) {
  fail("SWAGGER_ENABLED", "debe ser true o false");
}

const SWAGGER_ENABLED = swaggerEnabledValue
  ? swaggerEnabledValue === "true"
  : NODE_ENV !== "production";

export default Object.freeze({
  PORT,
  MONGODB_URI,
  NODE_ENV,

  MOCKS_ENABLED,
  LOGGER_TEST_ENABLED,
  SWAGGER_ENABLED,

  UPLOADS_DIR: process.env.UPLOADS_DIR?.trim() || "uploads",

  LOG_LEVEL,
  LOGS_DIR: process.env.LOGS_DIR?.trim() || "logs",

  JWT_SECRET,
  JWT_EXPIRES_IN,

  MAIL_ENABLED,
  MAIL_SECURE,
  MAIL_HOST: process.env.MAIL_HOST?.trim(),
  MAIL_PORT,
  MAIL_USER: process.env.MAIL_USER,
  MAIL_PASS: process.env.MAIL_PASS,
  MAIL_FROM: process.env.MAIL_FROM
});
