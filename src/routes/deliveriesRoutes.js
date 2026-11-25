import { Router } from "express";
import { getDeliveries } from "../controllers/deliveriesController.js";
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

export default router;
