import env from "./config/env.config.js";
import { getHealth } from "./controllers/health.controller.js";
import swaggerSpec from "./config/swagger.config.js";
import swaggerUi from "swagger-ui-express";
import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import passport from "passport";

import initializePassport from "./config/passport.config.js";

import productRoutes from "./routes/productRoutes.js";
import cartRoutes from "./routes/cartRoutes.js";
import eventsRoutes from "./routes/eventsRoutes.js";
import sessionsRoutes from "./routes/sessionsRoutes.js";
import usersRoutes from "./routes/usersRoutes.js";
import ordersRoutes from "./routes/ordersRoutes.js";
import deliveriesRoutes from "./routes/deliveriesRoutes.js";
import ticketsRoutes from "./routes/ticketsRoutes.js";
import mocksRoutes from "./routes/mocksRoutes.js";
import loggerRoutes from "./routes/loggerRoutes.js";

import { createHttpError } from "./utils/httpError.js";
import errorHandler from "./middlewares/errorHandler.js";
import { injectLogger, httpLogger } from "./middlewares/httpLogger.js";

const app = express();

app.use(cors());
app.use(express.json());
app.use(cookieParser());

app.use(injectLogger);
app.use(httpLogger);

initializePassport();
app.use(passport.initialize());

if (env.SWAGGER_ENABLED) {
  const exposedSwaggerSpec = structuredClone(swaggerSpec);

  if (env.NODE_ENV === "production") {
    for (const route of Object.keys(exposedSwaggerSpec.paths)) {
      if (
        route === "/api/mocks" ||
        route.startsWith("/api/mocks/") ||
        route === "/api/logger" ||
        route.startsWith("/api/logger/")
      ) {
        delete exposedSwaggerSpec.paths[route];
      }
    }

    exposedSwaggerSpec.tags = exposedSwaggerSpec.tags.filter(
      tag => !["Mocks", "Logger"].includes(tag.name)
    );

    exposedSwaggerSpec.info.description =
      "API REST de ShipNow desarrollada con Node.js, Express y MongoDB.";
  }

  app.get("/api/docs/openapi.json", (req, res) => {
    res.set("Cache-Control", "no-store");
    return res.json(exposedSwaggerSpec);
  });

  app.use(
    "/api/docs",
    swaggerUi.serve,
    swaggerUi.setup(exposedSwaggerSpec)
  );
}

app.get("/api/health", getHealth);

app.use("/api/products", productRoutes);
app.use("/api/carts", cartRoutes);
app.use("/api/events", eventsRoutes);
app.use("/api/sessions", sessionsRoutes);
app.use("/api/users", usersRoutes);
app.use("/api/orders", ordersRoutes);
app.use("/api/deliveries", deliveriesRoutes);
app.use("/api/tickets", ticketsRoutes);
if (env.MOCKS_ENABLED) {
  app.use("/api/mocks", mocksRoutes);
}
if (env.LOGGER_TEST_ENABLED) {
  app.use("/api/logger", loggerRoutes);
}

app.use((req, res, next) => {
  next(createHttpError(404, "Ruta no encontrada", "RESOURCE_NOT_FOUND"));
});

app.use(errorHandler);

export default app;
