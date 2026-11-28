import { randomUUID } from "node:crypto";

import {
  ROLES,
  ORDER_STATUS,
  ORDER_PRIORITY,
  DELIVERY_STATUS
} from "../constants/index.js";

import { createHash } from "../utils/hash.js";
import { generateTrackingCode } from "../utils/trackingCode.js";
import { createTrackingEvent } from "../utils/trackingValidation.js";

const names = [
  "Ana",
  "Luis",
  "Carlos",
  "María",
  "Sofía"
];

const lastNames = [
  "Pérez",
  "Gómez",
  "Rodríguez",
  "López",
  "Martínez"
];

const randomItem = array =>
  array[Math.floor(Math.random() * array.length)];

const generatePerson = async (role, prefix) => ({
  first_name: randomItem(names),
  last_name: randomItem(lastNames),
  email: `${prefix}-${randomUUID()}@example.test`,
  password: await createHash("123456"),
  role
});

export const generateMockUser = () =>
  generatePerson(ROLES.USER, "user");

export const generateMockDriver = () =>
  generatePerson(ROLES.DRIVER, "driver");

export const generateMockProduct = () => ({
  name: `Producto mock ${randomUUID()}`,
  category: "mock",
  price: 1000
});

export const generateMockOrder = (userId, productId, price = 1000) => ({
  user: userId,
  products: [{
    product: productId,
    quantity: 1
  }],
  status: ORDER_STATUS.PENDING,
  priority: ORDER_PRIORITY.MEDIUM,
  total: price
});

export const generateMockDelivery = (orderId, driverId) => {
  const createdAt = new Date();

  return {
    order: orderId,
    driver: driverId,
    status: DELIVERY_STATUS.PENDING,
    trackingCode: generateTrackingCode(),
    estimatedDeliveryAt: null,
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
    proofs: [],
    createdAt,
    trackingHistory: [
      createTrackingEvent({
        previousStatus: null,
        status: DELIVERY_STATUS.PENDING,
        changedBy: null,
        occurredAt: createdAt,
        notes: "Envio generado mediante mocks"
      })
    ]
  };
};
