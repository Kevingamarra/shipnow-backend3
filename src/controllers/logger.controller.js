import loggerService from "../services/logger.service.js";

export const testLogger = (req, res) => {
  const payload = loggerService.runTest();

  return res.status(200).json(payload);
};
