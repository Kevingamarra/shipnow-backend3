import mongoose from "mongoose";
import env from "../config/env.config.js";

export const getHealth = (req, res) => {
  const databaseConnected =
    mongoose.connection.readyState === 1;

  const statusCode = databaseConnected ? 200 : 503;

  res.set("Cache-Control", "no-store");

  return res.status(statusCode).json({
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
  });
};
