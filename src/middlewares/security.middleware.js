import env from "../config/env.config.js";
import { createHttpError } from "../utils/httpError.js";

const safeMethods = new Set([
  "GET",
  "HEAD",
  "OPTIONS"
]);

const allowedOrigins = new Set(env.CORS_ORIGINS);

export const corsOptions = {
  origin(origin, callback) {
    callback(
      null,
      typeof origin === "string" &&
      allowedOrigins.has(origin)
    );
  },
  credentials: true,
  methods: [
    "GET",
    "HEAD",
    "POST",
    "PUT",
    "PATCH",
    "DELETE",
    "OPTIONS"
  ],
  allowedHeaders: [
    "Content-Type",
    "Authorization"
  ],
  maxAge: 600
};

export const securityHeaders = (req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("X-Frame-Options", "DENY");
  res.set("Referrer-Policy", "no-referrer");

  if (req.path.startsWith("/api/")) {
    res.set("Cache-Control", "no-store");
  }

  next();
};

export const protectRequestOrigin = (req, res, next) => {
  if (safeMethods.has(req.method)) {
    return next();
  }

  const origin = req.get("Origin");

  if (origin === undefined) {
    return next();
  }

  if (allowedOrigins.has(origin)) {
    return next();
  }

  const sameOrigin =
    req.protocol + "://" + req.get("Host");

  if (origin === sameOrigin) {
    return next();
  }

  return next(
    createHttpError(
      403,
      "Origen de solicitud no autorizado",
      "FORBIDDEN"
    )
  );
};
