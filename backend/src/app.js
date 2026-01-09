import express from "express";
import cors from "cors";
import authRoutes from "./routes/auth.routes.js";
import transportRoutes from "./routes/transport.routes.js";

const app = express();

app.use(cors());
app.use(express.json());

app.use("/api/auth", authRoutes);

app.get("/", (req, res) => {
  res.send("🚀 Transport Planner API Running");
});

app.use("/api/transport", transportRoutes);

export default app;
