import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import {
  ROLES,
  DELIVERY_STATUS
} from "../src/constants/index.js";

import {
  assertDeliveryProofAllowed,
  DELIVERY_PROOF_STATES,
  MAX_DELIVERY_PROOFS
} from "../src/utils/deliveryProofValidation.js";

const ID = "aaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER = "bbbbbbbbbbbbbbbbbbbbbbbb";

const admin = { id: ID, role: ROLES.ADMIN };
const driver = { id: ID, role: ROLES.DRIVER };

function delivery(status = DELIVERY_STATUS.DELIVERED) {
  return {
    driver: new mongoose.Types.ObjectId(ID),
    status,
    proofs: []
  };
}

for (const status of Object.values(DELIVERY_STATUS)) {
  for (const actor of [admin, driver]) {
    test(`${actor.role} - ${status}`, () => {
      if (DELIVERY_PROOF_STATES.includes(status)) {
        assert.equal(
          assertDeliveryProofAllowed(delivery(status), actor),
          true
        );
      } else {
        assert.throws(
          () => assertDeliveryProofAllowed(
            delivery(status),
            actor
          ),
          error => error.status === 409
        );
      }
    });
  }
}

for (const role of [ROLES.USER, ROLES.ORGANIZER]) {
  test("Rol prohibido: " + role, () => {
    assert.throws(
      () => assertDeliveryProofAllowed(
        delivery(),
        { id: ID, role }
      ),
      error => error.status === 403
    );
  });
}

test("Sin autenticacion", () => {
  assert.throws(
    () => assertDeliveryProofAllowed(delivery(), null),
    error => error.status === 401
  );
});

test("Identidad invalida", () => {
  assert.throws(
    () => assertDeliveryProofAllowed(
      delivery(),
      { id: [ID], role: ROLES.ADMIN }
    ),
    error => error.status === 401
  );
});

test("Repartidor ajeno", () => {
  assert.throws(
    () => assertDeliveryProofAllowed(
      delivery(),
      { id: OTHER, role: ROLES.DRIVER }
    ),
    error => error.status === 404
  );
});

test("Referencia historica malformada", () => {
  assert.throws(
    () => assertDeliveryProofAllowed(
      { ...delivery(), driver: [ID] },
      driver
    ),
    error => error.status === 404
  );
});

test("Envio inexistente", () => {
  assert.throws(
    () => assertDeliveryProofAllowed(null, admin),
    error => error.status === 404
  );
});

test("Limite de comprobantes", () => {
  assert.throws(
    () => assertDeliveryProofAllowed(
      {
        ...delivery(),
        proofs: Array(MAX_DELIVERY_PROOFS).fill({})
      },
      admin
    ),
    error => error.status === 409
  );
});

test("Permite alcanzar el limite", () => {
  assert.equal(
    assertDeliveryProofAllowed(
      {
        ...delivery(),
        proofs: Array(MAX_DELIVERY_PROOFS - 1).fill({})
      },
      admin
    ),
    true
  );
});

for (const proofs of [null, undefined, {}, "invalid"]) {
  test("Comprobantes historicos invalidos", () => {
    assert.throws(
      () => assertDeliveryProofAllowed(
        { ...delivery(), proofs },
        admin
      ),
      error => error.status === 409
    );
  });
}

test("Sin conexion externa a MongoDB", () => {
  assert.equal(mongoose.connection.readyState, 0);
});
