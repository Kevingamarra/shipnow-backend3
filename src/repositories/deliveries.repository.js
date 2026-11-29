import {
  DELIVERY_PROOF_STATES,
  MAX_DELIVERY_PROOFS
} from "../utils/deliveryProofValidation.js";
import {
  assertDeliveryDeletionAllowed
} from "../utils/deliveryRemovalValidation.js";

import {
  validateDeliveryId as validateRemovalId,
  validateDeliveryVersion as validateRemovalVersion
} from "../utils/deliveryValidation.js";

import { DELIVERY_STATUS } from "../constants/index.js";
import {
  createTrackingEvent,
  validateTrackingHistory,
  assertTrackingTransitionCapacity,
  minimumTrackingSteps,
  MAX_TRACKING_EVENTS
} from "../utils/trackingValidation.js";
import {
  validateDeliveryDates
} from "../utils/deliveryValidation.js";
import Delivery from "../models/Delivery.js";

class DeliveriesRepository {
  async getAll(filters, { skip, limit }) {
    const [deliveries, total] = await Promise.all([
      Delivery.find(filters)
        .select("_id order driver status deliveredAt createdAt updatedAt")
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Delivery.countDocuments(filters)
    ]);

    return { deliveries, total };
  }

  async create(data) {
    return Delivery.create(data);
  }

  async getById(id) {
    return Delivery.findById(id).lean();
  }

  async getTrackingSummaryByCode(trackingCode) {
    return Delivery.findOne({
      trackingCode: {
        $eq: trackingCode,
        $type: "string"
      }
    })
      .select(
        "_id order driver trackingCode status " +
        "estimatedDeliveryAt shippedAt deliveredAt " +
        "cancelledAt createdAt"
      )
      .lean();
  }

  async getTrackingHistoryById(id) {
    return Delivery.findById(id)
      .select(
        "_id order driver trackingCode status " +
        "estimatedDeliveryAt shippedAt deliveredAt " +
        "cancelledAt createdAt " +
        "trackingHistory.previousStatus " +
        "trackingHistory.status " +
        "trackingHistory.occurredAt " +
        "trackingHistory.notes " +
        "trackingHistory.location " +
        "trackingHistory.changedBy"
      )
      .lean();
  }

  async getByTrackingCode(trackingCode) {
    return Delivery.findOne({
      trackingCode: {
        $eq: trackingCode,
        $type: "string"
      }
    }).lean();
  }


  async updateDetails(
    id,
    { expectedStatus, expectedVersion },
    changes
  ) {
    if (
      !Object.values(DELIVERY_STATUS).includes(expectedStatus) ||
      !Number.isSafeInteger(expectedVersion) ||
      expectedVersion < 0 ||
      expectedVersion >= Number.MAX_SAFE_INTEGER
    ) {
      throw new TypeError(
        "Se requiere estado y version esperados"
      );
    }

    if (
      !changes ||
      typeof changes !== "object" ||
      Array.isArray(changes) ||
      ![Object.prototype, null].includes(
        Object.getPrototypeOf(changes)
      )
    ) {
      throw new TypeError(
        "Los cambios deben ser un objeto"
      );
    }

    const allowedFields = new Set([
      "driver",
      "estimatedDeliveryAt"
    ]);

    const fields = Object.keys(changes);

    if (
      fields.length === 0 ||
      fields.some(
        field =>
          !allowedFields.has(field) ||
          changes[field] === undefined
      )
    ) {
      throw new TypeError(
        "Campos de actualizacion no permitidos"
      );
    }

    const update = Object.fromEntries(
      fields.map(field => [field, changes[field]])
    );

    return Delivery.findOneAndUpdate(
      {
        _id: id,
        status: expectedStatus,
        __v: expectedVersion
      },
      {
        $set: update,
        $inc: { __v: 1 }
      },
      {
        returnDocument: "after",
        runValidators: true
      }
    ).lean();
  }


  async transitionStatus(
    id,
    { expectedStatus, expectedVersion, expectedDriver },
    eventData
  ) {
    if (
      !Object.values(DELIVERY_STATUS).includes(expectedStatus) ||
      !Number.isSafeInteger(expectedVersion) ||
      expectedVersion < 0 ||
      expectedVersion >= Number.MAX_SAFE_INTEGER
    ) {
      throw new TypeError(
        "Se requiere una version esperada valida"
      );
    }

    if (
      !eventData ||
      typeof eventData !== "object" ||
      Array.isArray(eventData) ||
      ![Object.prototype, null].includes(
        Object.getPrototypeOf(eventData)
      )
    ) {
      throw new TypeError(
        "Los datos del movimiento no son validos"
      );
    }

    const ownershipFilter = expectedDriver === undefined
      ? {}
      : {
          driver: validateRemovalId(
            expectedDriver,
            "driver"
          )
        };

    const event = createTrackingEvent({
      ...eventData,
      previousStatus: expectedStatus
    });

    const current = await Delivery.findOne({
      _id: id,
      status: expectedStatus,
      __v: expectedVersion,
      ...ownershipFilter
    }).lean();

    if (!current) {
      return null;
    }

    validateTrackingHistory(
      current.trackingHistory,
      current.status,
      current.createdAt
    );

    assertTrackingTransitionCapacity(
      current.trackingHistory,
      event.status
    );

    const remainingSteps =
      minimumTrackingSteps(event.status);

    validateTrackingHistory(
      [...current.trackingHistory, event],
      event.status,
      current.createdAt
    );

    const changes = {
      status: event.status
    };

    if (
      event.status === DELIVERY_STATUS.IN_TRANSIT &&
      !current.shippedAt
    ) {
      changes.shippedAt = event.occurredAt;
    }

    if (
      event.status === DELIVERY_STATUS.DELIVERED
    ) {
      changes.deliveredAt = event.occurredAt;
    }

    if (
      event.status === DELIVERY_STATUS.CANCELLED
    ) {
      changes.cancelledAt = event.occurredAt;
    }

    validateDeliveryDates({
      ...current,
      ...changes
    });

    return Delivery.findOneAndUpdate(
      {
        _id: id,
        status: expectedStatus,
        __v: expectedVersion,
        ...ownershipFilter,
        trackingHistory: { $type: "array" },
        ["trackingHistory." + (MAX_TRACKING_EVENTS - 1 - remainingSteps)]: {
          $exists: false
        }
      },
      {
        $set: changes,
        $push: { trackingHistory: event },
        $inc: { __v: 1 }
      },
      {
        returnDocument: "after",
        runValidators: true
      }
    ).lean();
  }

  async cancel(id, conditions, eventData) {
    const deliveryId = validateRemovalId(id, "envio");

    return this.transitionStatus(
      deliveryId,
      conditions,
      {
        ...eventData,
        status: DELIVERY_STATUS.CANCELLED
      }
    );
  }

  async addProof(id, conditions, metadata) {
    const deliveryId = validateRemovalId(id, "envio");

    const expectedVersion = validateRemovalVersion(
      conditions.expectedVersion
    );

    if (!DELIVERY_PROOF_STATES.includes(
      conditions.expectedStatus
    )) {
      return null;
    }

    const filters = {
      _id: deliveryId,
      __v: expectedVersion,
      status: conditions.expectedStatus,
      proofs: { $type: "array" },
      ["proofs." + (MAX_DELIVERY_PROOFS - 1)]: {
        $exists: false
      }
    };

    if (conditions.expectedDriver !== undefined) {
      filters.driver = validateRemovalId(
        conditions.expectedDriver,
        "driver"
      );
    }

    return Delivery.findOneAndUpdate(
      filters,
      {
        $push: { proofs: metadata },
        $inc: { __v: 1 }
      },
      {
        returnDocument: "after",
        runValidators: true
      }
    ).lean();
  }

  async deletePending(id, expectedVersion) {
    const deliveryId = validateRemovalId(id, "envio");

    validateRemovalVersion(expectedVersion);

    const current = await Delivery.findOne({
      _id: deliveryId,
      __v: expectedVersion
    }).lean();

    if (!current) {
      return null;
    }

    assertDeliveryDeletionAllowed(current);

    return Delivery.findOneAndDelete({
      _id: deliveryId,
      __v: expectedVersion,
      status: DELIVERY_STATUS.PENDING,
      proofs: { $size: 0 },
      trackingHistory: {
        $eq: current.trackingHistory
      },
      createdAt: current.createdAt,
      estimatedDeliveryAt:
        current.estimatedDeliveryAt ?? null,
      shippedAt: null,
      deliveredAt: null,
      cancelledAt: null
    }).lean();
  }

}

export default new DeliveriesRepository();
