import Cart from "../models/Cart.js";

class CartsRepository {
  async getAll({ skip, limit }) {
    const [carts, total] = await Promise.all([
      Cart.find()
        .sort({ _id: 1 })
        .skip(skip)
        .limit(limit)
        .populate("products.product")
        .lean(),
      Cart.countDocuments()
    ]);

    return { carts, total };
  }

  async getById(id) {
    return await Cart.findById(id).populate("products.product");
  }

  async getByIdWithoutPopulate(id) {
    return await Cart.findById(id);
  }

  async create() {
    return await Cart.create({ products: [] });
  }

  async update(id, data) {
    return await Cart.findByIdAndUpdate(
      id,
      data,
      { new: true, runValidators: true }
    );
  }

  async save(cart) {
    return await cart.save();
  }
}

export default new CartsRepository();
