import User from "../models/User.js";

class UsersRepository {

  async getAll(filters, { skip, limit }) {
    const [users, total] = await Promise.all([
      User.find(filters)
        .select("_id first_name last_name email role")
        .sort({ _id: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      User.countDocuments(filters)
    ]);

    return { users, total };
  }

  async getById(id) {
    return await User.findById(id)
      .select("-password -__v");
  }

  async getByEmail(email) {
    return await User.findOne({ email })
      .select("-password -__v");
  }

  async getByEmailForAuthentication(email) {
    return await User.findOne({ email })
      .select("_id email role password");
  }


  async addDocument(id, metadata) {
    return User.findByIdAndUpdate(
      id,
      { $push: { documents: metadata } },
      {
        returnDocument: "after",
        runValidators: true
      }
    ).select("-password -__v");
  }

  async create(userData) {
    return await User.create(userData);
  }
}

export default new UsersRepository();
