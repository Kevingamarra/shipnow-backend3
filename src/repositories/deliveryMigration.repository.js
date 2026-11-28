import Delivery from "../models/Delivery.js";

import {
  generateLegacyTrackingCode
} from "../utils/trackingCode.js";

const missingTrackingCode = () => ({
  $or: [
    { trackingCode: { $exists: false } },
    { trackingCode: null }
  ]
});

export class DeliveryMigrationRepository {
  constructor({
    collection = null,
    ensureIndexes = () => Delivery.createIndexes()
  } = {}) {
    this.collection = collection;
    this.ensureIndexes = ensureIndexes;
  }

  async migrateTrackingCodes({
    dryRun = true,
    batchSize = 100
  } = {}) {
    if (typeof dryRun !== "boolean") {
      throw new TypeError("dryRun debe ser booleano");
    }

    if (
      !Number.isInteger(batchSize) ||
      batchSize < 1 ||
      batchSize > 1000
    ) {
      throw new RangeError(
        "batchSize debe ser un entero entre 1 y 1000"
      );
    }

    const collection =
      this.collection ?? Delivery.collection;

    const result = {
      dryRun,
      scanned: 0,
      planned: 0,
      updated: 0,
      skipped: 0,
      conflicts: 0
    };

    if (!dryRun) {
      await this.ensureIndexes();
    }

    const cursor = collection.find(
      missingTrackingCode(),
      {
        projection: {
          _id: 1
        }
      }
    ).batchSize(batchSize);

    try {
      for await (const document of cursor) {
        result.scanned++;

        const trackingCode =
          generateLegacyTrackingCode(document._id);

        const existing = await collection.findOne(
          {
            trackingCode: {
              $eq: trackingCode,
              $type: "string"
            },
            _id: { $ne: document._id }
          },
          {
            projection: { _id: 1 }
          }
        );

        if (existing) {
          result.conflicts++;
          continue;
        }

        result.planned++;

        if (dryRun) {
          continue;
        }

        try {
          const update = await collection.updateOne(
            {
              _id: document._id,
              ...missingTrackingCode()
            },
            {
              $set: { trackingCode }
            }
          );

          if (update.modifiedCount === 1) {
            result.updated++;
          } else {
            result.skipped++;
          }
        } catch (error) {
          if (error.code === 11000) {
            result.conflicts++;
            continue;
          }

          throw error;
        }
      }
    } finally {
      await cursor.close();
    }

    return result;
  }
}

export default new DeliveryMigrationRepository();
