import Product from "../models/Product.js";

class ProductsRepository {

  async getAll(filter = {}, sortOption = { _id: 1 }, page = 1, limit = 10) {
    const [products, totalProducts] = await Promise.all([
      Product.find(filter)
        .sort(sortOption)
        .skip((page - 1) * limit)
        .limit(limit)
        .select("-__v")
        .lean(),
      Product.countDocuments(filter)
    ]);

    return {
      products,
      totalProducts
    };
  }

  async getById(id) {
    return await Product.findById(id)
      .select("-__v");
  }

  async create(productData) {
    return await Product.create(productData);
  }

  async delete(id) {
    return await Product.findByIdAndDelete(id);
  }
}

export default new ProductsRepository();
