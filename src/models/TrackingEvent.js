import mongoose from "mongoose";
import { DELIVERY_STATUS } from "../constants/index.js";

const trackingEventSchema = new mongoose.Schema(
  {
    previousStatus: {
      type: String,
      enum: Object.values(DELIVERY_STATUS),
      default: null
    },

    status: {
      type: String,
      enum: Object.values(DELIVERY_STATUS),
      required: true
    },

    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },

    occurredAt: {
      type: Date,
      default: Date.now,
      required: true
    },

    notes: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ""
    },

    location: {
      type: String,
      trim: true,
      maxlength: 200,
      default: ""
    }
  }
);

export default trackingEventSchema;
