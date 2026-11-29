import deliveriesService from "../services/deliveries.service.js";

export const getDeliveries = async (req, res, next) => {
  try {
    const result = await deliveriesService.getAll(
      req.query,
      req.user
    );

    res.json({
      status: "success",
      ...result
    });
  } catch (error) {
    next(error);
  }
};

export const createDelivery = async (req, res, next) => {
  try {
    const payload = await deliveriesService.create(
      req.body,
      req.user
    );

    res.status(201).json({
      status: "success",
      payload
    });
  } catch (error) {
    next(error);
  }
};

export const getDeliveryById = async (req, res, next) => {
  try {
    const payload = await deliveriesService.getById(
      req.params.id,
      req.user
    );

    res.status(200).json({
      status: "success",
      payload
    });
  } catch (error) {
    next(error);
  }
};

export const updateDelivery = async (req, res, next) => {
  try {
    const payload = await deliveriesService.updateDetails(
      req.params.id,
      req.body,
      req.user
    );

    res.status(200).json({
      status: "success",
      payload
    });
  } catch (error) {
    next(error);
  }
};


export const updateDeliveryStatus = async (
  req,
  res,
  next
) => {
  try {
    const payload =
      await deliveriesService.transitionStatus(
        req.params.id,
        req.body,
        req.user
      );

    res.status(200).json({
      status: "success",
      payload
    });
  } catch (error) {
    next(error);
  }
};


export const getDeliveryTracking = async (
  req, res, next
) => {
  try {
    const payload =
      await deliveriesService.getTrackingByCode(
        req.params.code,
        req.user
      );

    res.status(200).json({
      status: "success",
      payload
    });
  } catch (error) {
    next(error);
  }
};

export const getDeliveryHistory = async (
  req, res, next
) => {
  try {
    const payload =
      await deliveriesService.getTrackingHistory(
        req.params.id,
        req.user
      );

    res.status(200).json({
      status: "success",
      payload
    });
  } catch (error) {
    next(error);
  }
};

export const cancelDelivery = async (
  req,
  res,
  next
) => {
  try {
    const payload = await deliveriesService.cancelDelivery(
      req.params.id,
      req.body,
      req.user
    );

    return res.status(200).json({
      status: "success",
      payload
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteDelivery = async (
  req,
  res,
  next
) => {
  try {
    await deliveriesService.deleteDelivery(
      req.params.id,
      req.user
    );

    return res.status(204).end();
  } catch (error) {
    return next(error);
  }
};

export const authorizeDeliveryProof = async (
  req, res, next
) => {
  try {
    await deliveriesService.assertProofAccess(
      req.params.id,
      req.user
    );

    return next();
  } catch (error) {
    return next(error);
  }
};

export const addDeliveryProof = async (
  req, res, next
) => {
  try {
    const payload = await deliveriesService.addProof(
      req.params.id,
      req.file,
      req.user,
      req.body
    );

    return res.status(201).json({
      status: "success",
      message: "Comprobante cargado correctamente",
      payload
    });
  } catch (error) {
    return next(error);
  }
};
