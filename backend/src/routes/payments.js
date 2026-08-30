import express from "express";
import { FailedPayment } from "../models/FailedPayment.js";
import { seedDatabase } from "../seed.js";
import { diagnoseAndDecide, MAX_TOTAL_ATTEMPTS } from "../services/agentService.js";
import { executeAction, resolveDocumentUpdate } from "../services/recoveryExecutor.js";

const router = express.Router();

// POST /api/payments/seed
router.post("/seed", async (req, res) => {
  try {
    const count = req.body?.count;
    const inserted = await seedDatabase({ count });
    res.json({ inserted: inserted.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/payments
router.get("/", async (req, res) => {
  try {
    const payments = await FailedPayment.find().sort({ createdAt: -1 });
    res.json(payments);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/payments/:id
router.get("/:id", async (req, res) => {
  try {
    const payment = await FailedPayment.findById(req.params.id);
    if (!payment) return res.status(404).json({ error: "Not found" });
    res.json(payment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

/**
 * Runs one full agent cycle (diagnose -> bounded decide -> execute -> log)
 * against a single FailedPayment document. Shared by both the single-case
 * and batch routes below.
 */
async function runAgentCycle(payment) {
  if (payment.status !== "open") {
    return { skipped: true, reason: `status is already "${payment.status}"` };
  }
  if (payment.attempts.length >= MAX_TOTAL_ATTEMPTS) {
    payment.status = "unrecoverable";
    payment.maxAttemptsReached = true;
    await payment.save();
    return { skipped: true, reason: "max attempts already reached" };
  }

  const decision = await diagnoseAndDecide(payment, payment.attempts);
  const execResult = await executeAction(decision.action, payment);

  payment.attempts.push({
    attemptNumber: decision.attemptNumber,
    timestamp: new Date(),
    agentReasoning: decision.overrideNote
      ? `${decision.reasoning} [Model recommended a different action; see override note.]`
      : decision.reasoning,
    actionTaken: decision.action,
    outcome: execResult.outcome,
    overrideNote: decision.overrideNote,
  });

  payment.failureCategory = decision.failureCategory;

  const docUpdate = resolveDocumentUpdate(decision.action, execResult.outcome, payment);
  Object.assign(payment, docUpdate);
  if (decision.action === "give_up" || payment.attempts.length >= MAX_TOTAL_ATTEMPTS) {
    payment.maxAttemptsReached = payment.attempts.length >= MAX_TOTAL_ATTEMPTS || decision.action === "give_up";
  }

  await payment.save();
  return { skipped: false, decision, execResult, payment };
}

// POST /api/payments/:id/process
router.post("/:id/process", async (req, res) => {
  try {
    const payment = await FailedPayment.findById(req.params.id);
    if (!payment) return res.status(404).json({ error: "Not found" });
    const result = await runAgentCycle(payment);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/payments/process-batch
router.post("/process-batch", async (req, res) => {
  try {
    const openPayments = await FailedPayment.find({ status: "open" });
    const results = [];
    for (const payment of openPayments) {
      try {
        const result = await runAgentCycle(payment);
        results.push({ id: payment._id, ...result });
      } catch (err) {
        results.push({ id: payment._id, error: err.message });
      }
    }
    const processed = results.filter((r) => !r.skipped && !r.error).length;
    const recovered = results.filter((r) => r.payment?.status === "recovered").length;
    res.json({ totalOpenAtStart: openPayments.length, processed, recovered, results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
