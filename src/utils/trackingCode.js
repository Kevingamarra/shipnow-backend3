import {
  randomBytes,
  createHash
} from "node:crypto";

import {
  validateDeliveryId
} from "./deliveryValidation.js";

export function generateTrackingCode() {
  return `SN-${randomBytes(8).toString("hex").toUpperCase()}`;
}

export function generateLegacyTrackingCode(id) {
  const normalized = validateDeliveryId(
    String(id),
    "delivery"
  );

  const hash = createHash("sha256")
    .update(`shipnow:legacy:${normalized}`)
    .digest("hex")
    .slice(0, 16)
    .toUpperCase();

  return `SN-${hash}`;
}
