import ERROR_DICTIONARY from "./errorDictionary.js";

class CustomError extends Error {
  constructor({
    code = "INTERNAL_ERROR",
    message,
    status
  } = {}) {
    const registered =
      typeof code === "string" &&
      Object.hasOwn(ERROR_DICTIONARY, code);

    const resolvedCode = registered
      ? code
      : "INTERNAL_ERROR";

    const definition = ERROR_DICTIONARY[resolvedCode];

    const validStatus =
      Number.isInteger(status) &&
      status >= 400 &&
      status <= 599;

    super(
      registered && typeof message === "string"
        ? message
        : definition.message
    );

    this.name = "CustomError";
    this.code = resolvedCode;
    this.status = registered && validStatus
      ? status
      : definition.status;

    Error.captureStackTrace?.(this, CustomError);
  }
}

export default CustomError;
