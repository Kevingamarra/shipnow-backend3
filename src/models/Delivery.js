import mongoose from "mongoose";
import {
  generateTrackingCode
} from "../utils/trackingCode.js";
import fileMetadataSchema from "./FileMetadata.js";
import trackingEventSchema from "./TrackingEvent.js";
import { DELIVERY_STATUS } from "../constants/index.js";
import { MAX_TRACKING_EVENTS } from "../utils/trackingValidation.js";



const deliverySchema = new mongoose.Schema(
  {
    order: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Order",
      required: true
    },

    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    status: {
      type: String,
      enum: Object.values(DELIVERY_STATUS),
      default: DELIVERY_STATUS.PENDING,
      required: true
    },

    trackingCode: {
      type: String,
      default: function () {
        return this.isNew === true
          ? generateTrackingCode()
          : undefined;
      },
      required: true,
      immutable: true,
      match: /^SN-[A-F0-9]{16}$/
    },

    estimatedDeliveryAt: {
      type: Date,
      default: null
    },

    shippedAt: {
      type: Date,
      default: null
    },

    deliveredAt: {
      type: Date,
      default: null
    },

    cancelledAt: {
      type: Date,
      default: null
    },

    proofs: {
      type: [fileMetadataSchema],
      default: []
    },

    trackingHistory: {
      type: [trackingEventSchema],
      default: [],
      validate: {
        validator: (history) =>
          Array.isArray(history) &&
          history.length <= MAX_TRACKING_EVENTS,
        message: "El historial supera el límite permitido"
      }
    }
  },
  {
    timestamps: true
  }
);

deliverySchema.index({ createdAt: -1, _id: -1 });
deliverySchema.index({ status: 1, createdAt: -1, _id: -1 });
deliverySchema.index({ driver: 1, createdAt: -1, _id: -1 });
deliverySchema.index({ order: 1, createdAt: -1, _id: -1 });

deliverySchema.index(
  { trackingCode: 1 },
  {
    name: "delivery_tracking_code_unique",
    unique: true,
    partialFilterExpression: {
      trackingCode: { $type: "string" }
    }
  }
);

export default mongoose.model("Delivery", deliverySchema);
