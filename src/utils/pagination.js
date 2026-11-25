import { createHttpError } from "./httpError.js";

export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 10;
export const MAX_LIMIT = 100;
export const MAX_PAGE = 10000;

const parsePositiveInteger = (value, name, fallback, max) => {
  if (value === undefined) {
    return fallback;
  }

  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) {
    throw createHttpError(
      400,
      `El parámetro ${name} debe ser un entero positivo`,
      "BAD_REQUEST"
    );
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed > max) {
    throw createHttpError(
      400,
      `El parámetro ${name} no puede superar ${max}`,
      "BAD_REQUEST"
    );
  }

  return parsed;
};

export const parsePagination = (query = {}) => {
  const page = parsePositiveInteger(
    query.page,
    "page",
    DEFAULT_PAGE,
    MAX_PAGE
  );

  const limit = parsePositiveInteger(
    query.limit,
    "limit",
    DEFAULT_LIMIT,
    MAX_LIMIT
  );

  return {
    page,
    limit,
    skip: (page - 1) * limit
  };
};

export const buildPagination = ({ page, limit, total }) => {
  const totalPages = Math.ceil(total / limit);

  return {
    page,
    limit,
    total,
    totalPages,
    hasPrevPage: page > 1 && totalPages > 0,
    hasNextPage: page < totalPages
  };
};
