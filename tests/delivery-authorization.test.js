import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import { ROLES, DELIVERY_STATUS } from "../src/constants/index.js";
import { normalizeStoredDeliveryId } from "../src/utils/deliveryIdentity.js";
import {
  assertTrackingActorAllowed,
  validateTrackingHistory
} from "../src/utils/trackingValidation.js";

import service from "../src/services/deliveries.service.js";
import orders from "../src/repositories/orders.repository.js";

const ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER = "bbbbbbbbbbbbbbbbbbbbbbbb";

const invalidIds = [
  null,
  undefined,
  "",
  "invalid",
  123,
  true,
  [],
  [ID],
  { _id: ID },
  { toString: () => ID },
  { toHexString: () => ID },
  Buffer.from(ID)
];

for (const [index, value] of invalidIds.entries()) {
  test("Identidad invalida " + index, () => {
    assert.equal(normalizeStoredDeliveryId(value), null);
  });
}

test("Normaliza ID string", () => {
  assert.equal(normalizeStoredDeliveryId(ID), ID);
});

test("Normaliza ID mayuscula", () => {
  assert.equal(normalizeStoredDeliveryId(ID.toUpperCase()), ID);
});

test("Normaliza ObjectId real", () => {
  assert.equal(
    normalizeStoredDeliveryId(new mongoose.Types.ObjectId(ID)),
    ID
  );
});

for (const [index, driver] of invalidIds.entries()) {
  test("Lectura rechaza propietario invalido " + index, async () => {
    await assert.rejects(
      () => service.assertDeliveryReadOwnership(
        { driver },
        { id: ID, role: ROLES.DRIVER }
      ),
      error => error.status === 404
    );
  });

  test("Tracking rechaza propietario invalido " + index, () => {
    assert.throws(
      () => assertTrackingActorAllowed(
        { id: ID, role: ROLES.DRIVER },
        {
          driver,
          status: DELIVERY_STATUS.PREPARING
        },
        DELIVERY_STATUS.IN_TRANSIT
      ),
      error => error.status === 404
    );
  });
}

test("Repartidor asignado conserva acceso", async () => {
  assert.equal(
    await service.assertDeliveryReadOwnership(
      { driver: new mongoose.Types.ObjectId(ID) },
      { id: ID, role: ROLES.DRIVER }
    ),
    true
  );
});

test("Repartidor ajeno recibe 404", async () => {
  await assert.rejects(
    () => service.assertDeliveryReadOwnership(
      { driver: OTHER },
      { id: ID, role: ROLES.DRIVER }
    ),
    error => error.status === 404
  );
});

test("Administrador conserva acceso", async () => {
  assert.equal(
    await service.assertDeliveryReadOwnership(
      {},
      { id: ID, role: ROLES.ADMIN }
    ),
    true
  );
});

test("Usuario no consulta pedido con referencia malformada", async () => {
  const original = orders.getOwnershipById;
  let calls = 0;

  try {
    orders.getOwnershipById = async () => {
      calls++;
      return { user: ID };
    };

    await assert.rejects(
      () => service.assertDeliveryReadOwnership(
        { order: [OTHER] },
        { id: ID, role: ROLES.USER }
      ),
      error => error.status === 404
    );

    assert.equal(calls, 0);
  } finally {
    orders.getOwnershipById = original;
  }
});

test("Usuario propietario conserva acceso", async () => {
  const original = orders.getOwnershipById;

  try {
    orders.getOwnershipById = async id => {
      assert.equal(id, OTHER);
      return { user: new mongoose.Types.ObjectId(ID) };
    };

    assert.equal(
      await service.assertDeliveryReadOwnership(
        { order: OTHER },
        { id: ID, role: ROLES.USER }
      ),
      true
    );
  } finally {
    orders.getOwnershipById = original;
  }
});

test("Usuario rechaza propietario historico malformado", async () => {
  const original = orders.getOwnershipById;

  try {
    orders.getOwnershipById = async () => ({ user: [ID] });

    await assert.rejects(
      () => service.assertDeliveryReadOwnership(
        { order: OTHER },
        { id: ID, role: ROLES.USER }
      ),
      error => error.status === 404
    );
  } finally {
    orders.getOwnershipById = original;
  }
});

test("Usuario rechaza pedido inexistente", async () => {
  const original = orders.getOwnershipById;

  try {
    orders.getOwnershipById = async () => null;

    await assert.rejects(
      () => service.assertDeliveryReadOwnership(
        { order: OTHER },
        { id: ID, role: ROLES.USER }
      ),
      error => error.status === 404
    );
  } finally {
    orders.getOwnershipById = original;
  }
});

for (const changedBy of [
  [ID],
  { toString: () => ID },
  { toHexString: () => ID }
]) {
  test("Historial rechaza actor malformado", () => {
    assert.throws(
      () => validateTrackingHistory(
        [{
          previousStatus: null,
          status: DELIVERY_STATUS.PENDING,
          occurredAt: new Date(),
          changedBy
        }],
        DELIVERY_STATUS.PENDING
      ),
      error => error.status === 400
    );
  });
}

test("Historial conserva actor ObjectId", () => {
  assert.equal(
    validateTrackingHistory(
      [{
        previousStatus: null,
        status: DELIVERY_STATUS.PENDING,
        occurredAt: new Date(),
        changedBy: new mongoose.Types.ObjectId(ID)
      }],
      DELIVERY_STATUS.PENDING
    ),
    true
  );
});

test("Validaciones aisladas sin conexion MongoDB", () => {
  assert.equal(mongoose.connection.readyState, 0);
});
