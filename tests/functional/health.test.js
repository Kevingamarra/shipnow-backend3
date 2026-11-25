import { describe, it } from "mocha";
import { expect } from "chai";
import request from "supertest";
import mongoose from "mongoose";

import app from "../../src/app.js";
import env from "../../src/config/env.config.js";

const api = request(app);

describe("Modulo 8 - Health Check", () => {

  it("Responde HTTP 200 con MongoDB conectado", async () => {
    expect(mongoose.connection.readyState).to.equal(1);

    const response = await api.get("/api/health");

    expect(response.status).to.equal(200);
    expect(response.body.status).to.equal("ok");
    expect(response.body.message).to.equal("Servidor activo");
    expect(response.body.services.database).to.equal("connected");
  });

  it("Permite consultar el estado sin autenticacion", async () => {
    const response = await api.get("/api/health");

    expect(response.status).to.equal(200);
    expect(response.body.status).to.equal("ok");
    expect(response.headers["set-cookie"]).to.equal(undefined);
  });

  it("Informa correctamente el ambiente de ejecucion", async () => {
    const response = await api.get("/api/health");

    expect(response.status).to.equal(200);
    expect(response.body.environment).to.equal("test");
    expect(response.body.environment).to.equal(env.NODE_ENV);
  });

  it("Devuelve un uptime valido y no decreciente", async () => {
    const first = await api.get("/api/health");
    const second = await api.get("/api/health");

    expect(first.status).to.equal(200);
    expect(second.status).to.equal(200);

    expect(Number.isInteger(first.body.uptime)).to.equal(true);
    expect(Number.isInteger(second.body.uptime)).to.equal(true);

    expect(first.body.uptime).to.be.at.least(0);
    expect(second.body.uptime).to.be.at.least(first.body.uptime);
  });

  it("Devuelve un timestamp reciente en formato ISO", async () => {
    const before = Date.now();

    const response = await api.get("/api/health");

    const after = Date.now();

    expect(response.status).to.equal(200);

    const timestamp = response.body.timestamp;
    const parsed = Date.parse(timestamp);

    expect(Number.isFinite(parsed)).to.equal(true);
    expect(new Date(parsed).toISOString()).to.equal(timestamp);
    expect(parsed).to.be.within(before, after);
  });

  it("Devuelve JSON sin almacenamiento en cache", async () => {
    const response = await api.get("/api/health");

    expect(response.status).to.equal(200);
    expect(response.headers["content-type"]).to.include("application/json");
    expect(response.headers["cache-control"]).to.equal("no-store");
  });

  it("No expone credenciales ni informacion interna sensible", async () => {
    const response = await api.get("/api/health");

    expect(response.status).to.equal(200);

    expect(response.body).to.have.all.keys(
      "status",
      "message",
      "environment",
      "uptime",
      "timestamp",
      "services"
    );

    expect(response.body.services).to.have.all.keys(
      "database"
    );

    const serialized = JSON.stringify(response.body);

    for (const sensitive of [
      env.JWT_SECRET,
      env.MONGODB_URI,
      env.MAIL_PASS,
      "JWT_SECRET",
      "MONGODB_URI",
      "MAIL_PASS",
      "stack"
    ].filter(Boolean)) {
      expect(serialized).not.to.include(sensitive);
    }
  });

  const unavailableStates = [
    { state: 0, name: "desconectado" },
    { state: 2, name: "conectando" },
    { state: 3, name: "desconectando" }
  ];

  for (const { state, name } of unavailableStates) {
    it("Responde HTTP 503 con MongoDB " + name, async () => {
      const connection = mongoose.connection;

      const originalDescriptor =
        Object.getOwnPropertyDescriptor(
          connection,
          "readyState"
        );

      if (
        originalDescriptor &&
        !originalDescriptor.configurable
      ) {
        throw new Error(
          "readyState no permite una simulacion segura"
        );
      }

      Object.defineProperty(connection, "readyState", {
        configurable: true,
        enumerable: originalDescriptor?.enumerable ?? false,
        get: () => state
      });

      try {
        const response = await api.get("/api/health");

        expect(response.status).to.equal(503);
        expect(response.body.status).to.equal("degraded");

        expect(response.body.message).to.equal(
          "Servicio temporalmente no disponible"
        );

        expect(response.body.services.database).to.equal(
          "unavailable"
        );

        expect(response.body.environment).to.equal("test");

        expect(response.headers["cache-control"]).to.equal(
          "no-store"
        );

        expect(Number.isInteger(response.body.uptime)).to.equal(true);

        expect(response.body).to.have.all.keys(
          "status",
          "message",
          "environment",
          "uptime",
          "timestamp",
          "services"
        );

        expect(response.body.services).to.have.all.keys(
          "database"
        );

      } finally {
        if (originalDescriptor) {
          Object.defineProperty(
            connection,
            "readyState",
            originalDescriptor
          );
        } else {
          delete connection.readyState;
        }
      }

      expect(mongoose.connection.readyState).to.equal(1);
    });
  }
});
