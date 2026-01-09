import express from "express";
import { calculateTransport } from "../controllers/transport.controller.js";
import authMiddleware from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/calculate", authMiddleware, calculateTransport);

export default router;
