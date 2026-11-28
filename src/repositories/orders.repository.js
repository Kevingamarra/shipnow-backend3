import Order from "../models/Order.js";

class OrdersRepository {
  async getAll(filters, { skip, limit }) {
    const [orders, total] = await Promise.all([
      Order.find(filters)
        .select("_id user status priority total createdAt updatedAt")
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Order.countDocuments(filters)
    ]);

    return { orders, total };
  }

  async getById(id) {
    return Order.findById(id);
  }

  async getOwnershipById(id) {
    return Order.findById(id)
      .select("_id user")
      .lean();
  }

  async create(data) {
    return Order.create(data);
  }


  async addProof(id, metadata) {
    return Order.findByIdAndUpdate(
      id,
      { $push: { proofs: metadata } },
      {
        returnDocument: "after",
        runValidators: true
      }
    );
  }

  async updateStatus(id, status) {
    return Order.findByIdAndUpdate(
      id,
      { status },
      { returnDocument: "after", runValidators: true }
    );
  }
}

export default new OrdersRepository();
