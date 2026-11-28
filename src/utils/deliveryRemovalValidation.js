import {
  DELIVERY_STATUS
} from "../constants/index.js";

import {
  createHttpError
} from "./httpError.js";

import {
  validateDeliveryVersion,
  validateDeliveryDates
} from "./deliveryValidation.js";

import {
  validateTrackingUpdate,
  validateTrackingHistory
} from "./trackingValidation.js";

function invalid(message) {
  return createHttpError(
    400,
    message,
    "VALIDATION_ERROR"
  );
}

function conflict(message) {
  return createHttpError(
    409,
    message,
    "RESOURCE_CONFLICT"
  );
}

export function validateDeliveryCancellation(data = {}) {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    ![Object.prototype, null].includes(
      Object.getPrototypeOf(data)
    )
  ) {
    throw invalid(
      "Los datos de cancelacion no son validos"
    );
  }

  const allowed = ["notes", "location"];

  for (const field of Reflect.ownKeys(data)) {
    if (
      !allowed.includes(field) ||
      data[field] === undefined
    ) {
      throw invalid(
        "Campos de cancelacion no permitidos"
      );
    }
  }

  return validateTrackingUpdate({
    ...data,
    status: DELIVERY_STATUS.CANCELLED
  });
}

export function assertDeliveryDeletionAllowed(delivery) {
  if (!delivery) {
    throw createHttpError(
      404,
      "Envio no encontrado",
      "RESOURCE_NOT_FOUND"
    );
  }

  if (
    delivery.status !== DELIVERY_STATUS.PENDING
  ) {
    throw conflict(
      "Solo se pueden eliminar envios pendientes"
    );
  }

  validateDeliveryVersion(delivery.__v);

  if (
    !Array.isArray(delivery.proofs) ||
    delivery.proofs.length !== 0
  ) {
    throw conflict(
      "El envio contiene comprobantes o requiere revision"
    );
  }

  if (
    !Array.isArray(delivery.trackingHistory) ||
    delivery.trackingHistory.length !== 1
  ) {
    throw conflict(
      "El historial del envio debe conservarse"
    );
  }

  if (
    !delivery.createdAt ||
    delivery.shippedAt != null ||
    delivery.deliveredAt != null ||
    delivery.cancelledAt != null
  ) {
    throw conflict(
      "Las fechas del envio impiden su eliminacion"
    );
  }

  try {
    validateDeliveryDates(delivery);

    validateTrackingHistory(
      delivery.trackingHistory,
      delivery.status,
      delivery.createdAt
    );
  } catch (error) {
    if ([400, 409].includes(error.status)) {
      throw conflict(
        "El envio contiene informacion inconsistente"
      );
    }

    throw error;
  }

  return true;
}
