import { MongoMemoryReplSet } from "mongodb-memory-server";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";

let mongoServer;

try {
  console.log("Iniciando MongoDB Replica Set temporal para testing...");

  mongoServer = await MongoMemoryReplSet.create({
    replSet: {
      count: 1,
      dbName: "shipnow_test",
      ip: "127.0.0.1",
      storageEngine: "wiredTiger"
    }
  });

  const testEnv = {
    ...process.env,
    NODE_ENV: "test",
    PORT: "4001",
    MONGODB_URI: mongoServer.getUri("shipnow_test"),
    JWT_SECRET: randomBytes(32).toString("hex"),
    JWT_EXPIRES_IN: "1h",
    MAIL_HOST: "",
    MAIL_PORT: "",
    MAIL_USER: "",
    MAIL_PASS: "",
    MAIL_FROM: ""
  };

  console.log("Replica Set de testing iniciado correctamente.");

  const exitCode = await new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        "./node_modules/mocha/bin/mocha.js",
        "--require",
        "tests/helpers/globalSetup.js",
        "tests/functional/**/*.test.js",
        "--timeout",
        "15000"
      ],
      {
        env: testEnv,
        stdio: "inherit"
      }
    );

    child.once("error", reject);
    child.once("exit", code => resolve(code ?? 1));
  });

  process.exitCode = exitCode;
} catch (error) {
  console.error("Error al ejecutar los tests:", error.message);
  process.exitCode = 1;
} finally {
  if (mongoServer) {
    await mongoServer.stop();
    console.log("MongoDB temporal cerrado correctamente.");
  }
}
