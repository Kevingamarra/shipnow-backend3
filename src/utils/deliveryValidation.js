import { DELIVERY_STATUS } from "../constants/index.js";
import { createHttpError } from "./httpError.js";

const invalid = (message) =>
  createHttpError(400, message, "VALIDATION_ERROR");

const OBJECT_ID_PATTERN = /^[a-fA-F0-9]{24}$/;
const TRACKING_PATTERN = /^SN-[A-F0-9]{16}$/;

const ISO_DATE_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;

export function validateDeliveryId(value, field = "id") {
  if (
    typeof value !== "string" ||
    !OBJECT_ID_PATTERN.test(value)
  ) {
    throw invalid(`El ID de ${field} no es válido`);
  }

  return value.toLowerCase();
}

export function validateDeliveryStatus(value) {
  if (
    typeof value !== "string" ||
    !Object.values(DELIVERY_STATUS).includes(value)
  ) {
    throw invalid("El estado del envío no es válido");
  }

  return value;
}

export function validateTrackingCode(value) {
  if (typeof value !== "string") {
    throw invalid("El código de seguimiento no es válido");
  }

  const code = value.trim().toUpperCase();

  if (!TRACKING_PATTERN.test(code)) {
    throw invalid("El código de seguimiento no es válido");
  }

  return code;
}

export function parseDeliveryDate(value, field) {
  if (value === undefined || value === null) {
    return null;
  }

  if (value instanceof Date) {
    if (!Number.isFinite(value.getTime())) {
      throw invalid(`La fecha ${field} no es válida`);
    }

    return new Date(value.getTime());
  }

  if (typeof value !== "string") {
    throw invalid(`La fecha ${field} no es válida`);
  }

  const match = ISO_DATE_PATTERN.exec(value);

  if (!match) {
    throw invalid(`La fecha ${field} no es válida`);
  }

  const [, y, m, d, h, min, sec, zone] = match;

  const year = Number(y);
  const month = Number(m);
  const day = Number(d);

  const leapYear =
    year % 4 === 0 &&
    (year % 100 !== 0 || year % 400 === 0);

  const monthDays = [
    31, leapYear ? 29 : 28, 31, 30,
    31, 30, 31, 31, 30, 31, 30, 31
  ];

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > monthDays[month - 1] ||
    Number(h) > 23 ||
    Number(min) > 59 ||
    Number(sec) > 59
  ) {
    throw invalid(`La fecha ${field} no es válida`);
  }

  if (zone !== "Z") {
    const hours = Number(zone.slice(1, 3));
    const minutes = Number(zone.slice(4, 6));

    if (hours > 23 || minutes > 59) {
      throw invalid(`La fecha ${field} no es válida`);
    }
  }

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw invalid(`La fecha ${field} no es válida`);
  }

  return date;
}

export function validateDeliveryDates(data = {}) {
  const dates = {};

  for (const field of [
    "createdAt",
    "estimatedDeliveryAt",
    "shippedAt",
    "deliveredAt",
    "cancelledAt"
  ]) {
    dates[field] = parseDeliveryDate(data[field], field);
  }

  const {
    createdAt,
    estimatedDeliveryAt,
    shippedAt,
    deliveredAt,
    cancelledAt
  } = dates;

  function assertChronology(first, second, message) {
    if (first && second && second < first) {
      throw invalid(message);
    }
  }

  assertChronology(
    createdAt,
    estimatedDeliveryAt,
    "La fecha estimada no puede ser anterior a la creación"
  );

  assertChronology(
    createdAt,
    shippedAt,
    "El despacho no puede ser anterior a la creación"
  );

  assertChronology(
    createdAt,
    deliveredAt,
    "La entrega no puede ser anterior a la creación"
  );

  assertChronology(
    createdAt,
    cancelledAt,
    "La cancelación no puede ser anterior a la creación"
  );

  assertChronology(
    shippedAt,
    deliveredAt,
    "La entrega no puede ser anterior al despacho"
  );

  assertChronology(
    shippedAt,
    cancelledAt,
    "La cancelación no puede ser anterior al despacho"
  );

  if (deliveredAt && cancelledAt) {
    throw invalid(
      "Un envío no puede estar entregado y cancelado simultáneamente"
    );
  }

  return dates;
}

function normalizeText(value, field, maxLength) {
  if (value === undefined) {
    return "";
  }

  if (typeof value !== "string") {
    throw invalid(`El campo ${field} debe ser un texto`);
  }

  const text = value.trim();

  if (text.length > maxLength) {
    throw invalid(
      `El campo ${field} supera los ${maxLength} caracteres`
    );
  }

  return text;
}

export function validateTrackingDetails(data = {}) {
  return {
    notes: normalizeText(data.notes, "notes", 500),
    location: normalizeText(data.location, "location", 200)
  };
}
