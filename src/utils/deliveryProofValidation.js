import {
  ROLES,
  DELIVERY_STATUS
} from "../constants/index.js";

import { createHttpError } from "./httpError.js";
import { normalizeStoredDeliveryId } from "./deliveryIdentity.js";

export const DELIVERY_PROOF_STATES = Object.freeze([
  DELIVERY_STATUS.OUT_FOR_DELIVERY,
  DELIVERY_STATUS.DELIVERED,
  DELIVERY_STATUS.FAILED
]);

export const MAX_DELIVERY_PROOFS = 20;

export function assertDeliveryProofAllowed(delivery, actor) {
  if (!actor) {
    throw createHttpError(
      401,
      "No autenticado",
      "UNAUTHORIZED"
    );
  }

  if (![ROLES.ADMIN, ROLES.DRIVER].includes(actor.role)) {
    throw createHttpError(
      403,
      "No tenes permisos para cargar comprobantes",
      "FORBIDDEN"
    );
  }

  const actorId = normalizeStoredDeliveryId(actor.id);

  if (!actorId) {
    throw createHttpError(
      401,
      "Identidad no valida",
      "UNAUTHORIZED"
    );
  }

  if (
    !delivery ||
    (
      actor.role === ROLES.DRIVER &&
      normalizeStoredDeliveryId(delivery.driver) !== actorId
    )
  ) {
    throw createHttpError(
      404,
      "Envio no encontrado",
      "RESOURCE_NOT_FOUND"
    );
  }

  if (!DELIVERY_PROOF_STATES.includes(delivery.status)) {
    throw createHttpError(
      409,
      "El estado del envio no permite cargar comprobantes",
      "RESOURCE_CONFLICT"
    );
  }

  if (
    !Array.isArray(delivery.proofs) ||
    delivery.proofs.length >= MAX_DELIVERY_PROOFS
  ) {
    throw createHttpError(
      409,
      "El envio no admite mas comprobantes o requiere revision",
      "RESOURCE_CONFLICT"
    );
  }

  return true;
}
