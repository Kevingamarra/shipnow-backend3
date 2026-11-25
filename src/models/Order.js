import mongoose from "mongoose";
import fileMetadataSchema from "./FileMetadata.js";
import { ORDER_STATUS, ORDER_PRIORITY } from "../constants/index.js";

const orderSchema = new mongoose.Schema(
  {
    proofs: {
      type: [fileMetadataSchema],
      default: []
    },

    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    products: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Product"
        },
        quantity: {
          type: Number,
          required: true
        }
      }
    ],

    status: {
      type: String,
      enum: Object.values(ORDER_STATUS),
      default: ORDER_STATUS.PENDING
    },

    priority: {
      type: String,
      enum: Object.values(ORDER_PRIORITY),
      default: ORDER_PRIORITY.MEDIUM
    },

    total: {
      type: Number,
      required: true
    }
  },
  {
    timestamps: true
  }
);

orderSchema.index({ createdAt: -1, _id: -1 });
orderSchema.index({ status: 1, createdAt: -1, _id: -1 });
orderSchema.index({ priority: 1, createdAt: -1, _id: -1 });
orderSchema.index({ user: 1, createdAt: -1, _id: -1 });

export default mongoose.model("Order", orderSchema);
