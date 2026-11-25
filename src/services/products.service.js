import { parsePagination, buildPagination } from "../utils/pagination.js";
import productsRepository from "../repositories/products.repository.js";
import { createHttpError } from "../utils/httpError.js";

class ProductsService {
  async getAll(query = {}) {
    const { page, limit } = parsePagination(query);
    const { sort, query: category } = query;

    if (sort !== undefined && !["asc", "desc"].includes(sort)) {
      throw createHttpError(
        400,
        "El ordenamiento debe ser asc o desc",
        "BAD_REQUEST"
      );
    }

    if (category !== undefined &&
        (typeof category !== "string" ||
         !category.trim() ||
         category.length > 100)) {
      throw createHttpError(
        400,
        "La categoría no es válida",
        "BAD_REQUEST"
      );
    }

    const filter = {};

    if (category !== undefined) {
      filter.category = category.trim();
    }

    const sortOption = sort
      ? { price: sort === "asc" ? 1 : -1, _id: 1 }
      : { _id: 1 };

    const { products, totalProducts } =
      await productsRepository.getAll(
        filter, sortOption, page, limit
      );

    const pagination = buildPagination({
      page, limit, total: totalProducts
    });

    const buildLink = targetPage => {
      const params = new URLSearchParams({
        page: String(targetPage),
        limit: String(limit)
      });

      if (sort) params.set("sort", sort);
      if (category !== undefined) {
        params.set("query", category.trim());
      }

      return "/api/products?" + params.toString();
    };

    return {
      payload: products,
      totalPages: pagination.totalPages,
      prevPage: pagination.hasPrevPage ? page - 1 : null,
      nextPage: pagination.hasNextPage ? page + 1 : null,
      page,
      hasPrevPage: pagination.hasPrevPage,
      hasNextPage: pagination.hasNextPage,
      prevLink: pagination.hasPrevPage ? buildLink(page - 1) : null,
      nextLink: pagination.hasNextPage ? buildLink(page + 1) : null
    };
  }

  async getById(id) {
    const product = await productsRepository.getById(id);

    if (!product) {
      throw createHttpError(
        404,
        "Producto no encontrado",
        "PRODUCT_NOT_FOUND"
      );
    }

    return product;
  }

  async create(productData) {
    return await productsRepository.create(productData);
  }

  async delete(id) {
    const product = await productsRepository.delete(id);

    if (!product) {
      throw createHttpError(
        404,
        "Producto no encontrado",
        "PRODUCT_NOT_FOUND"
      );
    }

    return product;
  }
}

export default new ProductsService();
