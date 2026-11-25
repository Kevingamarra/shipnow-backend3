import deliveriesService from "../services/deliveries.service.js";

export const getDeliveries = async (req, res, next) => {
  try {
    const result = await deliveriesService.getAll(req.query);

    res.json({
      status: "success",
      ...result
    });
  } catch (error) {
    next(error);
  }
};
