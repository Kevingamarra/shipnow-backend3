import logger from "../utils/logger.js";

class LoggerService {
  runTest() {
    logger.debug("Prueba del logger: debug");
  logger.http("Prueba del logger: http");
  logger.info("Prueba del logger: info");
  logger.warning("Prueba del logger: warning");
  logger.error("Prueba del logger: error");
  logger.fatal("Prueba del logger: fatal");

    return {
    status: "success",
    message: "Prueba del logger ejecutada",
    levels: ["debug", "http", "info", "warning", "error", "fatal"]
  };
  }
}

export default new LoggerService();
