import { uploadDeliveryProof } from "../config/multer.config.js";
import {
  authorizeDeliveryProof,
  addDeliveryProof
} from "../controllers/deliveriesController.js";
import { Router } from "express";
import {
  getDeliveries,
  createDelivery,
  getDeliveryById,
  updateDelivery,
  updateDeliveryStatus,
  getDeliveryTracking,
  getDeliveryHistory,
  cancelDelivery,
  deleteDelivery
} from "../controllers/deliveriesController.js";
import auth from "../middlewares/auth.middleware.js";
import authorize from "../middlewares/authorize.middleware.js";
import { ROLES } from "../constants/index.js";

const router = Router();

router.get(
  "/",
  auth,
  authorize(ROLES.ADMIN),
  getDeliveries
);

router.post(
  "/",
  auth,
  authorize(ROLES.ADMIN),
  createDelivery
);

router.get(
  "/tracking/:code",
  auth,
  authorize(ROLES.ADMIN, ROLES.DRIVER, ROLES.USER),
  getDeliveryTracking
);

router.get(
  "/:id/history",
  auth,
  authorize(ROLES.ADMIN, ROLES.DRIVER, ROLES.USER),
  getDeliveryHistory
);

router.get(
  "/:id",
  auth,
  authorize(ROLES.ADMIN, ROLES.DRIVER, ROLES.USER),
  getDeliveryById
);

router.patch(
  "/:id",
  auth,
  authorize(ROLES.ADMIN),
  updateDelivery
);

router.patch(
  "/:id/status",
  auth,
  authorize(ROLES.ADMIN, ROLES.DRIVER),
  updateDeliveryStatus
);


router.patch(
  "/:id/cancel",
  auth,
  authorize(ROLES.ADMIN),
  cancelDelivery
);

router.delete(
  "/:id",
  auth,
  authorize(ROLES.ADMIN),
  deleteDelivery
);

router.post(
  "/:id/proof",
  auth,
  authorize(ROLES.ADMIN, ROLES.DRIVER),
  authorizeDeliveryProof,
  uploadDeliveryProof,
  addDeliveryProof
);

export default router;
