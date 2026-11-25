import { parsePagination } from "../utils/pagination.js";
import eventsRepository from "../repositories/events.repository.js";
import { EVENT_STATUS, ROLES } from "../constants/index.js";
import { createHttpError } from "../utils/httpError.js";

class EventsService {
  async getAll(query = {}) {
    const { page, limit } = parsePagination(query);
    const filters = {};

    if (query.status !== undefined) {
      if (!Object.values(EVENT_STATUS).includes(query.status)) {
        throw createHttpError(
          400, "El estado del evento no es valido", "BAD_REQUEST"
        );
      }

      filters.status = query.status;
    }

    for (const field of ["category", "location"]) {
      if (query[field] !== undefined) {
        const value = query[field];

        if (typeof value !== "string" ||
            !value.trim() || value.length > 150) {
          throw createHttpError(
            400, "Filtro invalido: " + field, "BAD_REQUEST"
          );
        }

        filters[field] = value.trim();
      }
    }

    for (const [field, operator] of [
      ["dateFrom", "$gte"],
      ["dateTo", "$lte"]
    ]) {
      if (query[field] !== undefined) {
        const value = query[field];

        if (typeof value !== "string" ||
            !value.trim() ||
            Number.isNaN(new Date(value).getTime())) {
          throw createHttpError(
            400, "Fecha invalida: " + field, "BAD_REQUEST"
          );
        }

        filters.date ??= {};
        filters.date[operator] = new Date(value);
      }
    }

    if (filters.date?.$gte && filters.date?.$lte &&
        filters.date.$gte > filters.date.$lte) {
      throw createHttpError(
        400, "El rango de fechas no es valido", "BAD_REQUEST"
      );
    }

    const sort = query.sort === undefined ? "date" : query.sort;

    if (!["date", "price", "title", "capacity",
          "createdAt", "updatedAt", "category",
          "location", "status"].includes(sort)) {
      throw createHttpError(
        400, "El ordenamiento no es valido", "BAD_REQUEST"
      );
    }

    return await eventsRepository.getAll(
      filters, { page, limit, sort }
    );
  }

  async getById(id) {
    const event = await eventsRepository.getById(id);

    if (!event) {
      throw createHttpError(
        404,
        "Evento no encontrado",
        "EVENT_NOT_FOUND"
      );
    }

    return event;
  }

  assertOrganizerPermission(event, user) {
    if (
      user.role === ROLES.ORGANIZER &&
      event.organizer._id.toString() !== user.id
    ) {
      throw createHttpError(
        403,
        "No tenés permisos para modificar este evento",
        "FORBIDDEN"
      );
    }
  }

  async create(eventData) {
    if (
      !eventData.date ||
      Number.isNaN(new Date(eventData.date).getTime())
    ) {
      throw createHttpError(
        400,
        "La fecha del evento es inválida",
        "INVALID_EVENT_DATE"
      );
    }

    if (new Date(eventData.date) < new Date()) {
      throw createHttpError(
        400,
        "La fecha del evento no puede ser pasada",
        "EVENT_DATE_PASSED"
      );
    }

    if (
      !Number.isFinite(Number(eventData.capacity)) ||
      Number(eventData.capacity) <= 0
    ) {
      throw createHttpError(
        400,
        "La capacidad debe ser mayor a 0",
        "INVALID_EVENT_CAPACITY"
      );
    }

    if (
      !Number.isFinite(Number(eventData.price)) ||
      Number(eventData.price) < 0
    ) {
      throw createHttpError(
        400,
        "El precio no puede ser negativo",
        "INVALID_EVENT_PRICE"
      );
    }

    return await eventsRepository.create(eventData);
  }

  async update(id, eventData, user) {
    const event = await this.getById(id);

    this.assertOrganizerPermission(event, user);

    if (event.status === EVENT_STATUS.CANCELLED) {
      throw createHttpError(
        400,
        "No se puede modificar un evento cancelado",
        "EVENT_CANCELLED"
      );
    }

    if (
      eventData.capacity !== undefined &&
      (
        !Number.isFinite(Number(eventData.capacity)) ||
        Number(eventData.capacity) <= 0
      )
    ) {
      throw createHttpError(
        400,
        "La capacidad debe ser mayor a 0",
        "INVALID_EVENT_CAPACITY"
      );
    }

    if (
      eventData.price !== undefined &&
      (
        !Number.isFinite(Number(eventData.price)) ||
        Number(eventData.price) < 0
      )
    ) {
      throw createHttpError(
        400,
        "El precio no puede ser negativo",
        "INVALID_EVENT_PRICE"
      );
    }

    return await eventsRepository.update(id, eventData);
  }

  async updateStatus(id, status, user) {
    const event = await this.getById(id);

    this.assertOrganizerPermission(event, user);

    if (event.status === EVENT_STATUS.CANCELLED) {
      throw createHttpError(
        400,
        "No se puede cambiar el estado de un evento cancelado",
        "EVENT_CANCELLED"
      );
    }

    if (
      status === EVENT_STATUS.PUBLISHED &&
      (
        event.status === EVENT_STATUS.FINISHED ||
        event.status === EVENT_STATUS.CANCELLED
      )
    ) {
      throw createHttpError(
        400,
        "No se puede publicar un evento finalizado o cancelado",
        "EVENT_CANCELLED"
      );
    }

    return await eventsRepository.updateStatus(id, status);
  }

  async delete(id) {
    return await eventsRepository.delete(id);
  }
}

export default new EventsService();
