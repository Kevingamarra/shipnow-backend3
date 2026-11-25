import Delivery from "../models/Delivery.js";

class DeliveriesRepository {
  async getAll(filters, { skip, limit }) {
    const [deliveries, total] = await Promise.all([
      Delivery.find(filters)
        .select("_id order driver status deliveredAt createdAt updatedAt")
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Delivery.countDocuments(filters)
    ]);

    return { deliveries, total };
  }
}

export default new DeliveriesRepository();
