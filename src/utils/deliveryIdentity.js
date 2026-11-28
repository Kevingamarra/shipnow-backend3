import mongoose from "mongoose";

export function normalizeStoredDeliveryId(value) {
  if (value instanceof mongoose.Types.ObjectId) {
    return value.toHexString().toLowerCase();
  }

  if (
    typeof value === "string" &&
    /^[a-fA-F0-9]{24}$/.test(value)
  ) {
    return value.toLowerCase();
  }

  return null;
}
