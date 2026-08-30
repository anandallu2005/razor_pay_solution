import "dotenv/config";
import express from "express";
import cors from "cors";
import { connectDB } from "./db.js";
import paymentsRouter from "./routes/payments.js";
import metricsRouter from "./routes/metrics.js";

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api/payments", paymentsRouter);
app.use("/api/metrics", metricsRouter);

app.get("/api/health", (req, res) => res.json({ ok: true }));

const PORT = process.env.PORT || 4000;

connectDB()
  .then(() => {
    app.listen(PORT, () => console.log(`[server] listening on http://localhost:${PORT}`));
  })
  .catch((err) => {
    console.error("[server] failed to connect to MongoDB:", err.message);
    process.exit(1);
  });
