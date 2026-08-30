import mongoose from "mongoose";

const FAILURE_CATEGORIES = [
  "insufficient_funds",
  "bank_timeout",
  "card_declined",
  "mandate_expired",
  "network_error",
  "unknown",
];

const ACTIONS = [
  "retry_immediate",
  "retry_scheduled",
  "send_payment_link",
  "escalate_human",
  "give_up",
];

const OUTCOMES = ["success", "failed", "pending"];

const STATUSES = ["open", "recovered", "unrecoverable", "escalated"];

const AttemptSchema = new mongoose.Schema(
  {
    attemptNumber: { type: Number, required: true },
    timestamp: { type: Date, default: Date.now },
    agentReasoning: { type: String, required: true },
    actionTaken: { type: String, enum: ACTIONS, required: true },
    outcome: { type: String, enum: OUTCOMES, required: true },
    // Set when the bounded-rules layer overrode what the LLM recommended.
    // Kept separate from agentReasoning so the UI can visually flag it.
    overrideNote: { type: String, default: null },
  },
  { _id: false }
);

const FailedPaymentSchema = new mongoose.Schema({
  paymentId: { type: String, required: true, unique: true },
  orderId: { type: String, required: true },
  customerName: { type: String, required: true },
  customerContact: { type: String, required: true },
  amount: { type: Number, required: true }, // paise
  currency: { type: String, default: "INR" },
  failureReason: { type: String, required: true },
  failureCategory: { type: String, enum: FAILURE_CATEGORIES, default: "unknown" },
  createdAt: { type: Date, default: Date.now },
  attempts: { type: [AttemptSchema], default: [] },
  status: { type: String, enum: STATUSES, default: "open" },
  amountRecovered: { type: Number, default: 0 },
  maxAttemptsReached: { type: Boolean, default: false },
});

export const FailedPayment = mongoose.model("FailedPayment", FailedPaymentSchema);
export { FAILURE_CATEGORIES, ACTIONS, OUTCOMES, STATUSES };
