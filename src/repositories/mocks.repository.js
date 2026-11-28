import mongoose from "mongoose";
import User from "../models/User.js";
import Order from "../models/Order.js";
import Delivery from "../models/Delivery.js";
import Product from "../models/Product.js";

class MocksRepository {
  createObjectId() {
    return new mongoose.Types.ObjectId();
  }

  async runInTransaction(operation) {
    const session = await mongoose.startSession();

    try {
      return await session.withTransaction(
        () => operation(session)
      );
    } finally {
      await session.endSession();
    }
  }

  async insertUsers(users, session) {
    return User.insertMany(users, { session });
  }

  async insertProducts(products, session) {
    return Product.insertMany(products, { session });
  }

  async insertOrders(orders, session) {
    return Order.insertMany(orders, { session });
  }

  async insertDeliveries(deliveries, session) {
    return Delivery.insertMany(deliveries, { session });
  }
}

export default new MocksRepository();
