import multer from "multer";
import CustomError from "../errors/CustomError.js";
import ERROR_DICTIONARY from "../errors/errorDictionary.js";
import logger from "../utils/logger.js";

const errorHandler = (err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  let code = "INTERNAL_ERROR";
  let status = 500;

  if (err instanceof CustomError) {
    code = err.code;
    status = err.status;
  } else if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      code = "FILE_TOO_LARGE";
    } else if (
      err.code === "LIMIT_UNEXPECTED_FILE" ||
      err.code === "LIMIT_FILE_COUNT" ||
      err.code === "LIMIT_FIELD_COUNT"
    ) {
      code = "INVALID_FILE_FIELD";
    } else {
      code = "BAD_REQUEST";
    }

    status = ERROR_DICTIONARY[code].status;
  } else if (
    err?.type === "entity.parse.failed" &&
    err?.status === 400
  ) {
    code = "INVALID_JSON";
    status = 400;
  } else if (
    err?.type === "entity.too.large" &&
    err?.status === 413
  ) {
    code = "PAYLOAD_TOO_LARGE";
    status = 413;
  } else if (
    ["encoding.unsupported", "charset.unsupported"]
      .includes(err?.type) &&
    err?.status === 415
  ) {
    code = "UNSUPPORTED_ENCODING";
    status = 415;
  } else if (err?.name === "ValidationError") {
    code = "VALIDATION_ERROR";
    status = 400;
  } else if (err?.name === "CastError") {
    code = "BAD_REQUEST";
    status = 400;
  } else if (err?.code === 11000) {
    code = "RESOURCE_CONFLICT";
    status = 409;
  }

  if (
    !Object.hasOwn(ERROR_DICTIONARY, code) ||
    !Number.isInteger(status) ||
    status < 400 ||
    status > 599
  ) {
    code = "INTERNAL_ERROR";
    status = 500;
  }

  const definition = ERROR_DICTIONARY[code];

  const message =
    err instanceof CustomError && status < 500
      ? err.message
      : definition.message;

  const context = {
    code,
    status,
    method: req.method,
    path: req.originalUrl.split("?")[0]
  };

  if (status >= 500) {
    (req.logger ?? logger).error("Error inesperado al procesar una solicitud", {
      ...context
    });
  } else {
    (req.logger ?? logger).warning("Solicitud rechazada", context);
  }

  return res.status(status).json({
    status: "error",
    code,
    message
  });
};

export default errorHandler;
