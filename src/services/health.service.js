import env from "../config/env.config.js";
import healthRepository from "../repositories/health.repository.js";

class HealthService {
  getHealth() {
    const databaseConnected =
      healthRepository.isDatabaseConnected();

    return {
      statusCode: databaseConnected ? 200 : 503,
      payload: {
        status: databaseConnected ? "ok" : "degraded",
        message: databaseConnected
          ? "Servidor activo"
          : "Servicio temporalmente no disponible",
        environment: env.NODE_ENV,
        uptime: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
        services: {
          database: databaseConnected
            ? "connected"
            : "unavailable"
        }
      }
    };
  }
}

export default new HealthService();
