import express from "express";
import { FailedPayment } from "../models/FailedPayment.js";

const router = express.Router();

// GET /api/metrics
router.get("/", async (req, res) => {
  try {
    const all = await FailedPayment.find();

    const totalProcessed = all.filter((p) => p.attempts.length > 0).length;
    const recovered = all.filter((p) => p.status === "recovered");
    const totalRecoveredAmount = recovered.reduce((sum, p) => sum + (p.amountRecovered || 0), 0);
    const recoveryRate = totalProcessed > 0 ? (recovered.length / totalProcessed) * 100 : 0;

    const byCategory = {};
    for (const p of all) {
      const cat = p.failureCategory || "unknown";
      if (!byCategory[cat]) {
        byCategory[cat] = { total: 0, recovered: 0, amountRecovered: 0 };
      }
      byCategory[cat].total += 1;
      if (p.status === "recovered") {
        byCategory[cat].recovered += 1;
        byCategory[cat].amountRecovered += p.amountRecovered || 0;
      }
    }

    const byStatus = {};
    for (const p of all) {
      byStatus[p.status] = (byStatus[p.status] || 0) + 1;
    }

    res.json({
      totalPayments: all.length,
      totalProcessed,
      totalRecovered: recovered.length,
      recoveryRatePct: Number(recoveryRate.toFixed(1)),
      totalRecoveredAmountPaise: totalRecoveredAmount,
      totalRecoveredAmountRupees: Number((totalRecoveredAmount / 100).toFixed(2)),
      byCategory,
      byStatus,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
