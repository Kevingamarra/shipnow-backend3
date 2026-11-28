import { normalizeStoredDeliveryId } from "./deliveryIdentity.js";
import { DELIVERY_STATUS,
  DELIVERY_TRANSITIONS,
  DELIVERY_TERMINAL_STATES, ROLES } from "../constants/index.js";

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
    if (
      !event ||
      typeof event !== "object" ||
      Array.isArray(event)
    ) {
      throw invalid("El movimiento de tracking no es válido");
    }

    if (event.occurredAt === undefined) {
      throw invalid("La fecha del movimiento es obligatoria");
    }

    const changedBy = event.changedBy == null
      ? null
      : normalizeStoredDeliveryId(event.changedBy);

    if (event.changedBy != null && !changedBy) {
      throw invalid("El responsable del movimiento no es valido");
    }

    const normalized = createTrackingEvent({
      previousStatus: event.previousStatus,
      status: event.status,
      changedBy,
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

export function minimumTrackingSteps(currentStatus) {
  const initial = validateDeliveryStatus(currentStatus);

  const queue = [[initial, 0]];
  const visited = new Set();

  while (queue.length > 0) {
    const [status, steps] = queue.shift();

    if (DELIVERY_TERMINAL_STATES.includes(status)) {
      return steps;
    }

    if (visited.has(status)) {
      continue;
    }

    visited.add(status);

    for (const next of DELIVERY_TRANSITIONS[status]) {
      queue.push([next, steps + 1]);
    }
  }

  throw conflict(
    "El estado no tiene una ruta de finalizacion"
  );
}

export function assertTrackingTransitionCapacity(
  history,
  nextStatus
) {
  assertTrackingCapacity(history);

  if (history.length === 0) {
    throw invalid(
      "El historial debe tener un movimiento inicial"
    );
  }

  const last = history[history.length - 1];

  if (!last || typeof last !== "object") {
    throw invalid(
      "El ultimo movimiento de tracking no es valido"
    );
  }

  const { status } = validateDeliveryTransition(
    last.status,
    nextStatus
  );

  const remaining = minimumTrackingSteps(status);

  const required = history.length + 1 + remaining;

  if (required > MAX_TRACKING_EVENTS) {
    throw conflict(
      "El historial no tiene capacidad suficiente para finalizar el envio"
    );
  }

  return true;
}

const TRACKING_UPDATE_FIELDS = Object.freeze([
  "status",
  "notes",
  "location"
]);

const DRIVER_TRACKING_TRANSITIONS = Object.freeze({
  [DELIVERY_STATUS.PREPARING]: Object.freeze([
    DELIVERY_STATUS.IN_TRANSIT
  ]),
  [DELIVERY_STATUS.IN_TRANSIT]: Object.freeze([
    DELIVERY_STATUS.OUT_FOR_DELIVERY
  ]),
  [DELIVERY_STATUS.OUT_FOR_DELIVERY]: Object.freeze([
    DELIVERY_STATUS.DELIVERED,
    DELIVERY_STATUS.FAILED
  ]),
  [DELIVERY_STATUS.FAILED]: Object.freeze([
    DELIVERY_STATUS.IN_TRANSIT
  ])
});

export function validateTrackingUpdate(data) {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data) ||
    ![Object.prototype, null].includes(
      Object.getPrototypeOf(data)
    )
  ) {
    throw invalid(
      "Los datos del movimiento no son validos"
    );
  }

  const fields = Reflect.ownKeys(data);

  if (
    fields.some(field =>
      !TRACKING_UPDATE_FIELDS.includes(field) ||
      data[field] === undefined
    )
  ) {
    throw invalid(
      "Campos de tracking no permitidos"
    );
  }

  if (!Object.hasOwn(data, "status")) {
    throw invalid(
      "El estado del envio es obligatorio"
    );
  }

  const status = validateDeliveryStatus(data.status);

  const details = validateTrackingDetails({
    notes: data.notes,
    location: data.location
  });

  return {
    status,
    notes: details.notes,
    location: details.location
  };
}

export function assertTrackingActorAllowed(
  actor,
  delivery,
  nextStatus
) {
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
      "No tenes permisos para modificar el tracking",
      "FORBIDDEN"
    );
  }

  let actorId;

  try {
    actorId = validateDeliveryId(actor.id, "usuario");
  } catch {
    throw createHttpError(
      401,
      "Identidad no valida",
      "UNAUTHORIZED"
    );
  }

  const notFound = () => createHttpError(
    404,
    "Envio no encontrado",
    "RESOURCE_NOT_FOUND"
  );

  if (!delivery) {
    throw notFound();
  }

  if (
    actor.role === ROLES.DRIVER &&
    normalizeStoredDeliveryId(delivery.driver) !== actorId
  ) {
    throw notFound();
  }

  validateDeliveryTransition(
    delivery.status,
    nextStatus
  );

  if (
    actor.role === ROLES.DRIVER &&
    !(
      DRIVER_TRACKING_TRANSITIONS[delivery.status] || []
    ).includes(nextStatus)
  ) {
    throw createHttpError(
      403,
      "No tenes permisos para realizar esta transicion",
      "FORBIDDEN"
    );
  }

  return true;
}
