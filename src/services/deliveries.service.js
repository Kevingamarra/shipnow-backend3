import mongoose from "mongoose";
import deliveriesRepository from "../repositories/deliveries.repository.js";
import { ORDER_STATUS } from "../constants/index.js";
import { createHttpError } from "../utils/httpError.js";
import {
  parsePagination,
  buildPagination
} from "../utils/pagination.js";

class DeliveriesService {
  async getAll(query = {}) {
    const pagination = parsePagination(query);
    const filters = {};

    if (query.status !== undefined) {
      if (
        typeof query.status !== "string" ||
        !Object.values(ORDER_STATUS).includes(query.status)
      ) {
        throw createHttpError(
          400,
          "El estado de la entrega no es válido",
          "BAD_REQUEST"
        );
      }

      filters.status = query.status;
    }

    for (const field of ["driver", "order"]) {
      if (query[field] !== undefined) {
        if (
          typeof query[field] !== "string" ||
          !mongoose.isObjectIdOrHexString(query[field])
        ) {
          throw createHttpError(
            400,
            `El ID de ${field} no es válido`,
            "BAD_REQUEST"
          );
        }

        filters[field] = query[field];
      }
    }

    const { deliveries, total } =
      await deliveriesRepository.getAll(filters, pagination);

    return {
      payload: deliveries,
      pagination: buildPagination({
        ...pagination,
        total
      })
    };
  }
}

export default new DeliveriesService();
