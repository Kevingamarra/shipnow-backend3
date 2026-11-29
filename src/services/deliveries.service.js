import proofLogger from "../utils/logger.js";
import { validateFileSignature } from "./fileSignature.service.js";
import {
  validateRequiredFile,
  createFileMetadata,
  deleteUploadedFile
} from "./files.service.js";
import {
  assertDeliveryProofAllowed
} from "../utils/deliveryProofValidation.js";
import { normalizeStoredDeliveryId } from "../utils/deliveryIdentity.js";
import {
  validateDeliveryCancellation,
  assertDeliveryDeletionAllowed
} from "../utils/deliveryRemovalValidation.js";

import {
  validateTrackingCode
} from "../utils/deliveryValidation.js";

import {
  buildTrackingSummary,
  buildTrackingHistory
} from "../utils/trackingResponse.js";

import ordersRepository from "../repositories/orders.repository.js";
import usersRepository from "../repositories/users.repository.js";
import deliveryReferencesService from "./deliveryReferences.service.js";
import { DELIVERY_STATUS, ROLES } from "../constants/index.js";
import {
  validateDeliveryId,
  validateDeliveryDates,
  validateDeliveryUpdate,
  validateDeliveryVersion,
  assertDeliveryUpdateAllowed
} from "../utils/deliveryValidation.js";
import {
  createTrackingEvent,
  validateTrackingHistory,
  validateTrackingUpdate,
  assertTrackingActorAllowed,
  assertTrackingTransitionCapacity
} from "../utils/trackingValidation.js";
import mongoose from "mongoose";
import deliveriesRepository from "../repositories/deliveries.repository.js";
import { createHttpError } from "../utils/httpError.js";
import {
  parsePagination,
  buildPagination
} from "../utils/pagination.js";

class DeliveriesService {
  async getAll(query = {}, authenticatedUser) {
    await this.assertActorAccess(
      authenticatedUser,
      [ROLES.ADMIN],
      "No tenes permisos para listar envios"
    );

    const pagination = parsePagination(query);
    const filters = {};

    if (query.status !== undefined) {
      if (
        typeof query.status !== "string" ||
        !Object.values(DELIVERY_STATUS).includes(query.status)
      ) {
        throw createHttpError(
          400,
          "El estado de la entrega no es válido",
          "BAD_REQUEST"
        );
      }

      filters.status = query.status;
    }

    for (const field of ["driver", "order"]) {
      if (query[field] !== undefined) {
        if (
          typeof query[field] !== "string" ||
          !mongoose.isObjectIdOrHexString(query[field])
        ) {
          throw createHttpError(
            400,
            `El ID de ${field} no es válido`,
            "BAD_REQUEST"
          );
        }

        filters[field] = query[field];
      }
    }

    const { deliveries, total } =
      await deliveriesRepository.getAll(filters, pagination);

    return {
      payload: deliveries,
      pagination: buildPagination({
        ...pagination,
        total
      })
    };
  }

  async create(data, authenticatedUser) {
    const actor = await this.assertActorAccess(
      authenticatedUser,
      [ROLES.ADMIN],
      "No tenes permisos para crear envios"
    );

    if (
      !data ||
      typeof data !== "object" ||
      Array.isArray(data) ||
      ![Object.prototype, null].includes(
        Object.getPrototypeOf(data)
      )
    ) {
      throw createHttpError(
        400,
        "Los datos del envio no son validos",
        "VALIDATION_ERROR"
      );
    }

    const allowedFields = new Set([
      "order",
      "driver",
      "estimatedDeliveryAt"
    ]);

    if (
      Object.keys(data).some(
        field => !allowedFields.has(field)
      )
    ) {
      throw createHttpError(
        400,
        "Campos de creacion no permitidos",
        "VALIDATION_ERROR"
      );
    }

    const order = validateDeliveryId(
      data.order,
      "order"
    );

    const driver = validateDeliveryId(
      data.driver,
      "driver"
    );

    const changedBy = actor.id;

    const createdAt = new Date();

    const dates = validateDeliveryDates({
      createdAt,
      estimatedDeliveryAt: data.estimatedDeliveryAt
    });

    await deliveryReferencesService
      .validateCreationReferences({
        order,
        driver
      });

    const event = createTrackingEvent({
      status: DELIVERY_STATUS.PENDING,
      previousStatus: null,
      changedBy,
      occurredAt: createdAt
    });

    const trackingHistory = [event];

    validateTrackingHistory(
      trackingHistory,
      DELIVERY_STATUS.PENDING,
      createdAt
    );

    const delivery = {
      order,
      driver,
      status: DELIVERY_STATUS.PENDING,
      estimatedDeliveryAt: dates.estimatedDeliveryAt,
      createdAt,
      trackingHistory
    };

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.assertActorAccess(
          authenticatedUser,
          [ROLES.ADMIN],
          "No tenes permisos para crear envios"
        );

        const created =
          await deliveriesRepository.create(delivery);

        const result =
          typeof created.toObject === "function"
            ? created.toObject()
            : created;

        const { __v, ...payload } = result;

        return payload;
      } catch (error) {
        const trackingCollision =
          error.code === 11000 &&
          (
            error.keyPattern?.trackingCode === 1 ||
            Object.prototype.hasOwnProperty.call(
              error.keyValue ?? {},
              "trackingCode"
            )
          );

        if (!trackingCollision) {
          throw error;
        }

        if (attempt === 2) {
          throw createHttpError(
            409,
            "No se pudo generar un tracking unico",
            "RESOURCE_CONFLICT"
          );
        }
      }
    }
  }


  async assertActorAccess(
    authenticatedUser,
    allowedRoles,
    forbiddenMessage
  ) {
    if (!authenticatedUser) {
      throw createHttpError(
        401,
        "No autenticado",
        "UNAUTHORIZED"
      );
    }

    if (!allowedRoles.includes(authenticatedUser.role)) {
      throw createHttpError(
        403,
        forbiddenMessage,
        "FORBIDDEN"
      );
    }

    let actorId;

    try {
      actorId = validateDeliveryId(
        authenticatedUser.id,
        "usuario"
      );
    } catch {
      throw createHttpError(
        401,
        "Identidad no valida",
        "UNAUTHORIZED"
      );
    }

    const actor =
      await usersRepository.getById(actorId);

    if (!actor) {
      throw createHttpError(
        401,
        "Usuario no autenticado",
        "UNAUTHORIZED"
      );
    }

    if (
      actor.role !== authenticatedUser.role ||
      !allowedRoles.includes(actor.role)
    ) {
      throw createHttpError(
        403,
        "El usuario no tiene permisos vigentes",
        "FORBIDDEN"
      );
    }

    return {
      id: actorId,
      role: actor.role
    };
  }

  async assertReadAccess(authenticatedUser) {
    return this.assertActorAccess(
      authenticatedUser,
      [ROLES.ADMIN, ROLES.DRIVER, ROLES.USER],
      "No tenes permisos para consultar envios"
    );
  }

  async assertDeliveryReadOwnership(delivery, actor) {
    if (!actor) {
      throw createHttpError(
        401,
        "No autenticado",
        "UNAUTHORIZED"
      );
    }

    if (
      ![ROLES.ADMIN, ROLES.DRIVER, ROLES.USER]
        .includes(actor.role)
    ) {
      throw createHttpError(
        403,
        "No tenes permisos para consultar envios",
        "FORBIDDEN"
      );
    }

    const notFound = () =>
      createHttpError(
        404,
        "Envio no encontrado",
        "RESOURCE_NOT_FOUND"
      );

    if (!delivery) {
      throw notFound();
    }

    if (
      actor.role === ROLES.DRIVER &&
      normalizeStoredDeliveryId(delivery.driver) !== actor.id
    ) {
      throw notFound();
    }

    if (actor.role === ROLES.USER) {
      const orderId =
        normalizeStoredDeliveryId(delivery.order);

      if (!orderId) {
        throw notFound();
      }

      const order = await ordersRepository
        .getOwnershipById(orderId);

      if (
        !order ||
        normalizeStoredDeliveryId(order.user) !== actor.id
      ) {
        throw notFound();
      }
    }


    return true;
  }

  async getTrackingByCode(code, authenticatedUser) {
    const actor =
      await this.assertReadAccess(authenticatedUser);

    const trackingCode =
      validateTrackingCode(code);

    const delivery =
      await deliveriesRepository
        .getTrackingSummaryByCode(trackingCode);

    await this.assertDeliveryReadOwnership(
      delivery,
      actor
    );

    return buildTrackingSummary(
      delivery,
      actor.role
    );
  }

  async getTrackingHistory(id, authenticatedUser) {
    const actor =
      await this.assertReadAccess(authenticatedUser);

    const deliveryId =
      validateDeliveryId(id, "envio");

    const delivery =
      await deliveriesRepository
        .getTrackingHistoryById(deliveryId);

    await this.assertDeliveryReadOwnership(
      delivery,
      actor
    );

    return buildTrackingHistory(
      delivery,
      actor.role
    );
  }

  async getById(id, authenticatedUser) {
    const actor =
      await this.assertReadAccess(authenticatedUser);

    const deliveryId =
      validateDeliveryId(id, "envio");

    const delivery =
      await deliveriesRepository.getById(deliveryId);

    await this.assertDeliveryReadOwnership(delivery, actor);

    return {
      _id: delivery._id,
      order: delivery.order,
      driver: delivery.driver,
      status: delivery.status,
      trackingCode: delivery.trackingCode ?? null,
      estimatedDeliveryAt:
        delivery.estimatedDeliveryAt ?? null,
      shippedAt: delivery.shippedAt ?? null,
      deliveredAt: delivery.deliveredAt ?? null,
      cancelledAt: delivery.cancelledAt ?? null,
      createdAt: delivery.createdAt,
      updatedAt: delivery.updatedAt
    };
  }


  async assertUpdateAccess(authenticatedUser) {
    return this.assertActorAccess(
      authenticatedUser,
      [ROLES.ADMIN],
      "No tenes permisos para actualizar envios"
    );
  }

  async updateDetails(id, data, authenticatedUser) {
    await this.assertUpdateAccess(authenticatedUser);

    const deliveryId =
      validateDeliveryId(id, "envio");

    const changes =
      validateDeliveryUpdate(data);

    const current =
      await deliveriesRepository.getById(deliveryId);

    if (!current) {
      throw createHttpError(
        404,
        "Envio no encontrado",
        "RESOURCE_NOT_FOUND"
      );
    }

    assertDeliveryUpdateAllowed(current, changes);

    const expectedVersion =
      validateDeliveryVersion(current.__v);

    if (Object.hasOwn(changes, "driver")) {
      await deliveryReferencesService.validateDriver(
        changes.driver
      );
    }

    await this.assertUpdateAccess(authenticatedUser);

    const updated =
      await deliveriesRepository.updateDetails(
        deliveryId,
        {
          expectedStatus: current.status,
          expectedVersion
        },
        changes
      );

    if (!updated) {
      throw createHttpError(
        409,
        "El envio fue modificado durante la actualizacion",
        "RESOURCE_CONFLICT"
      );
    }

    return {
      _id: updated._id,
      order: updated.order,
      driver: updated.driver,
      status: updated.status,
      trackingCode: updated.trackingCode ?? null,
      estimatedDeliveryAt:
        updated.estimatedDeliveryAt ?? null,
      shippedAt: updated.shippedAt ?? null,
      deliveredAt: updated.deliveredAt ?? null,
      cancelledAt: updated.cancelledAt ?? null,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt
    };
  }


  async assertTrackingAccess(authenticatedUser) {
    return this.assertActorAccess(
      authenticatedUser,
      [ROLES.ADMIN, ROLES.DRIVER],
      "No tenes permisos para modificar el tracking"
    );
  }

  async transitionStatus(id, data, authenticatedUser) {
    const actor = await this.assertTrackingAccess(
      authenticatedUser
    );

    const deliveryId = validateDeliveryId(
      id,
      "envio"
    );

    const changes = validateTrackingUpdate(data);

    const current = await deliveriesRepository.getById(
      deliveryId
    );

    assertTrackingActorAllowed(
      actor,
      current,
      changes.status
    );

    const expectedVersion = validateDeliveryVersion(
      current.__v
    );

    if (!current.createdAt) {
      throw createHttpError(
        409,
        "El envio no tiene una fecha de creacion valida",
        "RESOURCE_CONFLICT"
      );
    }

    try {
      validateTrackingHistory(
        current.trackingHistory,
        current.status,
        current.createdAt
      );

      validateDeliveryDates(current);
    } catch (error) {
      if ([400, 409].includes(error.status)) {
        throw createHttpError(
          409,
          "El historial o las fechas del envio requieren revision",
          "RESOURCE_CONFLICT"
        );
      }

      throw error;
    }

    assertTrackingTransitionCapacity(
      current.trackingHistory,
      changes.status
    );

    const event = createTrackingEvent({
      previousStatus: current.status,
      status: changes.status,
      changedBy: actor.id,
      occurredAt: new Date(),
      notes: changes.notes,
      location: changes.location
    });

    const lastEvent =
      current.trackingHistory[
        current.trackingHistory.length - 1
      ];

    if (
      event.occurredAt < new Date(lastEvent.occurredAt) ||
      event.occurredAt < new Date(current.createdAt)
    ) {
      throw createHttpError(
        409,
        "La fecha del movimiento no respeta la cronologia",
        "RESOURCE_CONFLICT"
      );
    }

    await this.assertTrackingAccess(authenticatedUser);

    const updated = await deliveriesRepository.transitionStatus(
      deliveryId,
      {
        expectedStatus: current.status,
        expectedVersion,
        ...(actor.role === ROLES.DRIVER
          ? { expectedDriver: actor.id }
          : {})
      },
      event
    );

    if (!updated) {
      throw createHttpError(
        409,
        "El envio fue modificado durante la transicion",
        "RESOURCE_CONFLICT"
      );
    }

    return {
      _id: updated._id,
      order: updated.order,
      driver: updated.driver,
      status: updated.status,
      trackingCode: updated.trackingCode ?? null,
      estimatedDeliveryAt: updated.estimatedDeliveryAt ?? null,
      shippedAt: updated.shippedAt ?? null,
      deliveredAt: updated.deliveredAt ?? null,
      cancelledAt: updated.cancelledAt ?? null,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt
    };
  }

  async assertRemovalAccess(authenticatedUser) {
    return this.assertActorAccess(
      authenticatedUser,
      [ROLES.ADMIN],
      "No tenes permisos para cancelar o eliminar envios"
    );
  }

  async assertProofAccess(id, authenticatedUser) {
    const actor = await this.assertActorAccess(
      authenticatedUser,
      [ROLES.ADMIN, ROLES.DRIVER],
      "No tenes permisos para cargar comprobantes"
    );

    const deliveryId = validateDeliveryId(id, "envio");

    const delivery =
      await deliveriesRepository.getById(deliveryId);

    assertDeliveryProofAllowed(delivery, actor);

    return { actor, deliveryId, delivery };
  }

  async addProof(id, file, authenticatedUser, fields = {}) {
    try {
      const { actor, deliveryId, delivery } =
        await this.assertProofAccess(id, authenticatedUser);

      validateRequiredFile(file);

      if (Object.keys(fields).length !== 0) {
        throw createHttpError(
          400,
          "Solo se permite el campo file",
          "INVALID_FILE_FIELD"
        );
      }

      const expectedVersion =
        validateDeliveryVersion(delivery.__v);

      await validateFileSignature(file);

      const metadata = createFileMetadata(
        file,
        "DELIVERY_PROOF"
      );

      await this.assertActorAccess(
        authenticatedUser,
        [ROLES.ADMIN, ROLES.DRIVER],
        "No tenes permisos para cargar comprobantes"
      );

      const updated = await deliveriesRepository.addProof(
        deliveryId,
        {
          expectedVersion,
          expectedStatus: delivery.status,
          ...(actor.role === ROLES.DRIVER
            ? { expectedDriver: actor.id }
            : {})
        },
        metadata
      );

      if (!updated) {
        throw createHttpError(
          409,
          "El envio fue modificado durante la carga",
          "RESOURCE_CONFLICT"
        );
      }

      return {
        _id: updated._id,
        status: updated.status,
        proof: metadata,
        totalProofs: updated.proofs.length
      };
    } catch (error) {
      try {
        await deleteUploadedFile(file);
      } catch {
        proofLogger.error(
          "No se pudo limpiar un comprobante de entrega"
        );
      }

      throw error;
    }
  }

  async cancelDelivery(id, data, authenticatedUser) {
    await this.assertRemovalAccess(authenticatedUser);

    const deliveryId = validateDeliveryId(id, "envio");

    const changes = validateDeliveryCancellation(data);

    return this.transitionStatus(
      deliveryId,
      changes,
      authenticatedUser
    );
  }

  async deleteDelivery(id, authenticatedUser) {
    await this.assertRemovalAccess(authenticatedUser);

    const deliveryId = validateDeliveryId(id, "envio");

    const current = await deliveriesRepository.getById(
      deliveryId
    );

    assertDeliveryDeletionAllowed(current);

    const expectedVersion = validateDeliveryVersion(
      current.__v
    );

    await this.assertRemovalAccess(authenticatedUser);

    const deleted = await deliveriesRepository.deletePending(
      deliveryId,
      expectedVersion
    );

    if (!deleted) {
      throw createHttpError(
        409,
        "El envio fue modificado durante la eliminacion",
        "RESOURCE_CONFLICT"
      );
    }

    return true;
  }

}

export default new DeliveriesService();
