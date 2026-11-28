import {
  DELIVERY_STATUS,
  DELIVERY_TRANSITIONS,
  DELIVERY_TERMINAL_STATES
} from "../constants/index.js";

import { createHttpError } from "./httpError.js";

import {
  validateDeliveryId,
  validateDeliveryStatus,
  parseDeliveryDate,
  validateTrackingDetails
} from "./deliveryValidation.js";

export const MAX_TRACKING_EVENTS = 100;

const invalid = (message) =>
  createHttpError(400, message, "VALIDATION_ERROR");

const conflict = (message) =>
  createHttpError(409, message, "RESOURCE_CONFLICT");

export function validateDeliveryTransition(current, next) {
  const previousStatus = validateDeliveryStatus(current);
  const status = validateDeliveryStatus(next);

  if (previousStatus === status) {
    throw conflict("El envío ya tiene ese estado");
  }

  if (DELIVERY_TERMINAL_STATES.includes(previousStatus)) {
    throw conflict("El envío se encuentra en un estado terminal");
  }

  if (!DELIVERY_TRANSITIONS[previousStatus].includes(status)) {
    throw conflict("La transición de estado no está permitida");
  }

  return {
    previousStatus,
    status
  };
}

export function createTrackingEvent(data = {}) {
  const status = validateDeliveryStatus(data.status);

  const previousStatus =
    data.previousStatus === undefined ||
    data.previousStatus === null
      ? null
      : validateDeliveryStatus(data.previousStatus);

  if (previousStatus === null) {
    if (status !== DELIVERY_STATUS.PENDING) {
      throw invalid("El movimiento inicial debe ser PENDING");
    }
  } else {
    validateDeliveryTransition(previousStatus, status);
  }

  const changedBy =
    data.changedBy === undefined || data.changedBy === null
      ? null
      : validateDeliveryId(data.changedBy, "changedBy");

  const occurredAt = parseDeliveryDate(
    data.occurredAt === undefined
      ? new Date()
      : data.occurredAt,
    "occurredAt"
  );

  if (!occurredAt) {
    throw invalid("La fecha del movimiento es obligatoria");
  }

  const details = validateTrackingDetails(data);

  return {
    previousStatus,
    status,
    changedBy,
    occurredAt,
    ...details
  };
}

export function validateTrackingHistory(
  history,
  currentStatus,
  createdAt = null
) {
  const status = validateDeliveryStatus(currentStatus);

  if (!Array.isArray(history)) {
    throw invalid("El historial debe ser un array");
  }

  if (history.length > MAX_TRACKING_EVENTS) {
    throw conflict("El historial supera el límite permitido");
  }

  if (history.length === 0) {
    throw invalid("El historial debe tener un movimiento inicial");
  }

  const creationDate = parseDeliveryDate(
    createdAt,
    "createdAt"
  );

  let previous = null;

  for (const event of history) {
    if (!event || typeof event !== "object") {
      throw invalid("El movimiento de tracking no es válido");
    }

    if (event.occurredAt === undefined) {
      throw invalid("La fecha del movimiento es obligatoria");
    }

    const normalized = createTrackingEvent({
      previousStatus: event.previousStatus,
      status: event.status,
      changedBy: event.changedBy == null
        ? null
        : String(event.changedBy),
      occurredAt: event.occurredAt,
      notes: event.notes,
      location: event.location
    });

    if (previous === null) {
      if (normalized.previousStatus !== null) {
        throw invalid("El primer movimiento no debe tener estado anterior");
      }
    } else {
      if (normalized.previousStatus !== previous.status) {
        throw invalid("El historial contiene estados discontinuos");
      }

      if (normalized.occurredAt < previous.occurredAt) {
        throw invalid("El historial no respeta el orden cronológico");
      }
    }

    if (
      creationDate &&
      normalized.occurredAt < creationDate
    ) {
      throw invalid("El movimiento es anterior a la creación del envío");
    }

    previous = normalized;
  }

  if (previous.status !== status) {
    throw invalid("El historial no coincide con el estado actual");
  }

  return true;
}

export function assertTrackingCapacity(history) {
  if (!Array.isArray(history)) {
    throw invalid("El historial debe ser un array");
  }

  if (history.length >= MAX_TRACKING_EVENTS) {
    throw conflict("El historial alcanzó el límite permitido");
  }

  return true;
}
