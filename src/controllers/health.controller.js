import healthService from "../services/health.service.js";

export const getHealth = (req, res) => {
  const { statusCode, payload } =
    healthService.getHealth();

  res.set("Cache-Control", "no-store");

  return res.status(statusCode).json(payload);
};
