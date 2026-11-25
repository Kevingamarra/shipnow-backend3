import mongoose from "mongoose";
import { TICKET_STATUS } from "../constants/index.js";

import Ticket from "../models/Ticket.js";

class TicketsRepository {
  async create(ticketData) {
    return await Ticket.create(ticketData);
  }

  async getById(id) {
    return await Ticket.findById(id)
      .populate("user", "first_name last_name email")
      .populate("event");
  }

  async getByUser(userId, { skip, limit }) {
    const filters = { user: userId };

    const [tickets, total] = await Promise.all([
      Ticket.find(filters)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate("event", "title date location")
        .lean(),
      Ticket.countDocuments(filters)
    ]);

    return { tickets, total };
  }

  async getByEvent(eventId, { skip, limit }) {
    const filters = { event: eventId };

    const [tickets, total] = await Promise.all([
      Ticket.find(filters)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .populate("user", "first_name last_name email")
        .lean(),
      Ticket.countDocuments(filters)
    ]);

    return { tickets, total };
  }

  async getActiveByUserAndEvent(userId, eventId) {
    return await Ticket.findOne({
      user: userId,
      event: eventId,
      status: {
        $ne: TICKET_STATUS.CANCELLED
      }
    });
  }

  async getOccupiedSeatsByEvent(eventId) {
    const [result] = await Ticket.aggregate([
      {
        $match: {
          event: new mongoose.Types.ObjectId(eventId),
          status: {
            $ne: TICKET_STATUS.CANCELLED
          }
        }
      },
      {
        $group: {
          _id: null,
          occupiedSeats: { $sum: "$quantity" }
        }
      }
    ]);

    return result?.occupiedSeats ?? 0;
  }

  async update(id, data) {
    return await Ticket.findByIdAndUpdate(
      id,
      data,
      {
        new: true,
        runValidators: true
      }
    );
  }
}

export default new TicketsRepository();
