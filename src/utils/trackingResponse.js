import { ROLES } from "../constants/index.js";
import { createHttpError } from "./httpError.js";

import {
  validateDeliveryId,
  validateDeliveryStatus,
  validateTrackingCode,
  validateDeliveryDates
} from "./deliveryValidation.js";

import {
  validateTrackingHistory
} from "./trackingValidation.js";

const READ_ROLES = Object.freeze([
  ROLES.ADMIN,
  ROLES.DRIVER,
  ROLES.USER
]);

function assertResponseRole(role) {
  if (!READ_ROLES.includes(role)) {
    throw createHttpError(
      403,
      "No tenes permisos para consultar tracking",
      "FORBIDDEN"
    );
  }
}

function conflict() {
  return createHttpError(
    409,
    "La informacion de tracking no es consistente",
    "RESOURCE_CONFLICT"
  );
}

function normalizeStoredId(value, field) {
  if (value === null || value === undefined) {
    throw conflict();
  }

  if (
    typeof value !== "string" &&
    typeof value.toHexString !== "function"
  ) {
    throw conflict();
  }

  return validateDeliveryId(
    typeof value === "string"
      ? value
      : value.toHexString(),
    field
  );
}

export function buildTrackingSummary(delivery, role) {
  assertResponseRole(role);

  try {
    if (
      !delivery ||
      typeof delivery !== "object" ||
      Array.isArray(delivery)
    ) {
      throw conflict();
    }

    const dates = validateDeliveryDates(delivery);

    if (!dates.createdAt) {
      throw conflict();
    }

    const trackingCode =
      delivery.trackingCode === null ||
      delivery.trackingCode === undefined
        ? null
        : validateTrackingCode(delivery.trackingCode);

    if (
      trackingCode !== null &&
      trackingCode !== delivery.trackingCode
    ) {
      throw conflict();
    }

    return {
      _id: normalizeStoredId(delivery._id, "envio"),
      trackingCode,
      status: validateDeliveryStatus(delivery.status),
      estimatedDeliveryAt: dates.estimatedDeliveryAt,
      shippedAt: dates.shippedAt,
      deliveredAt: dates.deliveredAt,
      cancelledAt: dates.cancelledAt,
      createdAt: dates.createdAt
    };
  } catch {
    throw conflict();
  }
}

export function buildTrackingHistory(delivery, role) {
  const summary = buildTrackingSummary(delivery, role);

  try {
    const history = delivery.trackingHistory;

    // No se inventan movimientos para envios antiguos.
    if (
      history === null ||
      history === undefined ||
      (Array.isArray(history) && history.length === 0)
    ) {
      return {
        ...summary,
        historyAvailable: false,
        totalEvents: 0,
        history: []
      };
    }

    validateTrackingHistory(
      history,
      summary.status,
      summary.createdAt
    );

    const events = history.map(event => {
      const result = {
        previousStatus: event.previousStatus ?? null,
        status: event.status,
        occurredAt: new Date(event.occurredAt)
      };

      if (
        role === ROLES.ADMIN ||
        role === ROLES.DRIVER
      ) {
        result.notes = event.notes ?? "";
        result.location = event.location ?? "";
      }

      if (role === ROLES.ADMIN) {
        result.changedBy =
          event.changedBy === null ||
          event.changedBy === undefined
            ? null
            : normalizeStoredId(
                event.changedBy,
                "changedBy"
              );
      }

      return result;
    });

    return {
      ...summary,
      historyAvailable: true,
      totalEvents: events.length,
      history: events
    };
  } catch {
    throw conflict();
  }
}
