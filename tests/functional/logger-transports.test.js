import { describe, it } from "mocha";
import { expect } from "chai";
import fs from "node:fs/promises";
import path from "node:path";
import winston from "winston";

import logger from "../../src/utils/logger.js";
import env from "../../src/config/env.config.js";

describe("Winston - transports y niveles", function () {
  it("Conserva los seis niveles diferenciados", function () {
    expect(logger.levels).to.deep.equal({
      fatal: 0,
      error: 1,
      warning: 2,
      info: 3,
      http: 4,
      debug: 5
    });
  });

  it("No utiliza consola durante testing", function () {
    expect(env.NODE_ENV).to.equal("test");

    expect(logger.transports.some(
      transport =>
        transport instanceof winston.transports.Console
    )).to.equal(false);
  });

  it("Conserva los dos transports de archivos", function () {
    expect(logger.transports).to.have.lengthOf(2);

    expect(logger.transports.some(
      transport => transport.level === "error"
    )).to.equal(true);
  });

  it("Genera los nombres activos requeridos", async function () {
    const root = path.resolve(env.LOGS_DIR);

    logger.info("SHIPNOW_LOGGER_INFO_TEST");
    logger.error("SHIPNOW_LOGGER_ERROR_TEST");

    let combined = "";
    let errors = "";

    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        combined = await fs.readFile(
          path.join(root, "combined.log"),
          "utf8"
        );

        errors = await fs.readFile(
          path.join(root, "error.log"),
          "utf8"
        );

        if (
          combined.includes("SHIPNOW_LOGGER_INFO_TEST") &&
          errors.includes("SHIPNOW_LOGGER_ERROR_TEST")
        ) {
          break;
        }
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }

      await new Promise(resolve => setTimeout(resolve, 25));
    }

    expect(combined).to.include("SHIPNOW_LOGGER_INFO_TEST");
    expect(combined).to.include("SHIPNOW_LOGGER_ERROR_TEST");
    expect(errors).to.include("SHIPNOW_LOGGER_ERROR_TEST");
    expect(errors).not.to.include("SHIPNOW_LOGGER_INFO_TEST");
  });
});
