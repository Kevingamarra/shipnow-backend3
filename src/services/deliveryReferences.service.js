import ordersRepository from "../repositories/orders.repository.js";
import usersRepository from "../repositories/users.repository.js";

import {
  ROLES,
  ORDER_STATUS
} from "../constants/index.js";

import { createHttpError } from "../utils/httpError.js";
import { validateDeliveryId } from "../utils/deliveryValidation.js";

export class DeliveryReferencesService {
  constructor({
    orders = ordersRepository,
    users = usersRepository
  } = {}) {
    this.orders = orders;
    this.users = users;
  }

  async validateOrder(orderId) {
    const id = validateDeliveryId(orderId, "order");

    const order = await this.orders.getById(id);

    if (!order) {
      throw createHttpError(
        404,
        "Pedido no encontrado",
        "ORDER_NOT_FOUND"
      );
    }

    if (
      order.status === ORDER_STATUS.CANCELLED ||
      order.status === ORDER_STATUS.DELIVERED
    ) {
      throw createHttpError(
        409,
        "El estado del pedido no permite crear un envío",
        "RESOURCE_CONFLICT"
      );
    }

    return order;
  }

  async validateDriver(driverId) {
    const id = validateDeliveryId(driverId, "driver");

    const driver = await this.users.getById(id);

    if (!driver) {
      throw createHttpError(
        404,
        "Repartidor no encontrado",
        "USER_NOT_FOUND"
      );
    }

    if (driver.role !== ROLES.DRIVER) {
      throw createHttpError(
        400,
        "El usuario asignado debe tener el rol DRIVER",
        "VALIDATION_ERROR"
      );
    }

    return driver;
  }

  async validateActor(actorId) {
    if (actorId === undefined || actorId === null) {
      return null;
    }

    const id = validateDeliveryId(actorId, "changedBy");

    const actor = await this.users.getById(id);

    if (!actor) {
      throw createHttpError(
        404,
        "Responsable del movimiento no encontrado",
        "USER_NOT_FOUND"
      );
    }

    return actor;
  }

  async validateCreationReferences(data = {}) {
    const orderId = validateDeliveryId(data.order, "order");
    const driverId = validateDeliveryId(data.driver, "driver");

    const actorId =
      data.changedBy === undefined || data.changedBy === null
        ? null
        : validateDeliveryId(data.changedBy, "changedBy");

    const [order, driver, actor] = await Promise.all([
      this.validateOrder(orderId),
      this.validateDriver(driverId),
      this.validateActor(actorId)
    ]);

    return {
      order,
      driver,
      actor
    };
  }
}

export default new DeliveryReferencesService();
