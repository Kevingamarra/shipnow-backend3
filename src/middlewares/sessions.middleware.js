import passport from "passport";
import { createHttpError } from "../utils/httpError.js";

export const authenticateRegister = (req, res, next) => {
  const { first_name, last_name, email, password } = req.body ?? {};

  if (
    !first_name ||
    !last_name ||
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password
  ) {
    return next(
      createHttpError(
        400,
        "Todos los campos son obligatorios",
        "REQUIRED_FIELDS"
      )
    );
  }

  passport.authenticate("register", { session: false }, (err, user) => {
    if (err) {
      return next(err);
    }

    if (!user) {
      return next(
        createHttpError(400, "No se pudo registrar el usuario")
      );
    }

    req.user = user;
    return next();
  })(req, res, next);
};

export const authenticateLogin = (req, res, next) => {
  const { email, password } = req.body ?? {};

  if (
    typeof email !== "string" ||
    !email.trim() ||
    typeof password !== "string" ||
    !password
  ) {
    return next(
      createHttpError(
        400,
        "Email y contraseña son obligatorios",
        "MISSING_CREDENTIALS"
      )
    );
  }

  passport.authenticate("login", { session: false }, (err, user, info) => {
    if (err) {
      return next(err);
    }

    if (!user) {
      return next(
        createHttpError(
          401,
          "Credenciales inválidas"
        )
      );
    }

    req.user = user;
    return next();
  })(req, res, next);
};

export const authenticateCurrent = (req, res, next) => {
  passport.authenticate("current", { session: false }, (err, user) => {
    if (err) {
      return next(err);
    }

    if (!user) {
      return next(createHttpError(401, "No autenticado"));
    }

    req.user = user;
    return next();
  })(req, res, next);
};
