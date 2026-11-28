import {
  generateMockUser,
  generateMockDriver,
  generateMockOrder,
  generateMockProduct,
  generateMockDelivery
} from "../mocks/mocks.generator.js";

import mocksRepository from "../repositories/mocks.repository.js";
import { createHttpError } from "../utils/httpError.js";
import logger from "../utils/logger.js";

class MocksService {
  validateQty(value = 1) {
    const validType =
      typeof value === "number" ||
      (typeof value === "string" &&
        /^[1-9][0-9]{0,2}$/.test(value));

    const qty = validType ? Number(value) : NaN;

    if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
      logger.warning("Cantidad inválida solicitada para mocks");
      throw createHttpError(
        400,
        "qty debe ser un número entero entre 1 y 100",
        "INVALID_MOCK_QTY"
      );
    }

    return qty;
  }

  async generateUsers(qty = 1) {
    qty = this.validateQty(qty);
    const result = [];
    for (let i = 0; i < qty; i++) {
      result.push(await generateMockUser());
    }
    logger.debug("Usuarios mock generados", { quantity: result.length });
    return result;
  }

  async generateDrivers(qty = 1) {
    qty = this.validateQty(qty);
    const result = [];
    for (let i = 0; i < qty; i++) {
      result.push(await generateMockDriver());
    }
    logger.debug("Repartidores mock generados", { quantity: result.length });
    return result;
  }

  generateStandaloneOrders(qty = 1) {
    qty = this.validateQty(qty);

    return Array.from({ length: qty }, () =>
      this.generateOrders(
        1,
        mocksRepository.createObjectId()
      )[0]
    );
  }

  generateStandaloneDeliveries(qty = 1) {
    qty = this.validateQty(qty);

    return Array.from({ length: qty }, () =>
      this.generateDeliveries(
        1,
        mocksRepository.createObjectId(),
        mocksRepository.createObjectId()
      )[0]
    );
  }

  generateOrders(qty = 1, userId) {
    qty = this.validateQty(qty);

    const result = Array.from({ length: qty }, () =>
      generateMockOrder(
        userId,
        mocksRepository.createObjectId()
      )
    );
    logger.debug("Pedidos mock generados", { quantity: result.length });
    return result;
  }

  generateDeliveries(qty = 1, orderId, driverId) {
    qty = this.validateQty(qty);

    const result = Array.from(
      { length: qty },
      () => generateMockDelivery(orderId, driverId)
    );
    logger.debug("Entregas mock generadas", { quantity: result.length });
    return result;
  }

  async seed(qty = 1) {
    qty = this.validateQty(qty);

    try {
      const users = await this.generateUsers(qty);
      const drivers = await this.generateDrivers(qty);

      const products = Array.from(
        { length: qty },
        () => generateMockProduct()
      );

      const result = await mocksRepository.runInTransaction(
        async (session) => {

        const insertedUsers =
          await mocksRepository.insertUsers(users, session);

        const insertedDrivers =
          await mocksRepository.insertUsers(drivers, session);

        const insertedProducts =
          await mocksRepository.insertProducts(products, session);

        const ordersData = insertedUsers.map((user, index) =>
          generateMockOrder(
            user._id,
            insertedProducts[index]._id,
            insertedProducts[index].price
          )
        );

        const insertedOrders =
          await mocksRepository.insertOrders(ordersData, session);

        const deliveriesData = insertedOrders.map((order, index) =>
          generateMockDelivery(
            order._id,
            insertedDrivers[index]._id
          )
        );

        const insertedDeliveries =
          await mocksRepository.insertDeliveries(
            deliveriesData,
            session
          );

        return {
          productos: insertedProducts.length,
          usuarios: insertedUsers.length,
          repartidores: insertedDrivers.length,
          pedidos: insertedOrders.length,
          entregas: insertedDeliveries.length
        };
        }
      );

      logger.info("Seed de datos mock completado", result);
      return result;
    } catch (error) {
      logger.error("Falló el seed de datos mock", {
        code: "MOCK_SEED_FAILED"
      });
      if (error?.name === "CustomError") {
        throw error;
      }

      throw createHttpError(
        500,
        "No se pudieron insertar los datos de prueba",
        "MOCK_SEED_FAILED"
      );
    }
  }
}

export default new MocksService();
