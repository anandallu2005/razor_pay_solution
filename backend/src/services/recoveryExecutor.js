// Takes the agent's already-bounded decision and "executes" it: either a
// real, safe Razorpay test-mode call (Payment Links) or a clearly-labeled
// simulation where a live retry API isn't practical for a hackathon demo.
import Razorpay from "razorpay";

let razorpayClient = null;
function getRazorpay() {
  if (!razorpayClient) {
    const key_id = process.env.RAZORPAY_KEY_ID;
    const key_secret = process.env.RAZORPAY_KEY_SECRET;
    if (!key_id || !key_secret) {
      throw new Error("RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET not set");
    }
    razorpayClient = new Razorpay({ key_id, key_secret });
  }
  return razorpayClient;
}

// SIMULATED: retrying a real payment programmatically isn't something
// Razorpay's test-mode API supports out of the box for arbitrary failed
// orders, so we simulate the outcome with a weighted coin flip. This is
// explicitly labeled in the UI/reasoning trail as simulated, never
// presented as a live result.
function simulateRetryOutcome(successRate = 0.4) {
  return Math.random() < successRate ? "success" : "failed";
}

async function executeRetry(failedPayment, { scheduled }) {
  // In a full production build this would call Razorpay's create-order +
  // charge flow again with the saved payment method. For the demo we
  // simulate the result but keep the interface identical so swapping in a
  // real call later is a one-function change.
  const outcome = simulateRetryOutcome(0.4);
  return {
    outcome,
    note: `${scheduled ? "Scheduled" : "Immediate"} retry simulated (40% weighted success rate) — no live Razorpay retry call made.`,
  };
}

async function executeSendPaymentLink(failedPayment) {
  try {
    const rzp = getRazorpay();
    const link = await rzp.paymentLink.create({
      amount: failedPayment.amount,
      currency: failedPayment.currency || "INR",
      description: `Payment recovery for order ${failedPayment.orderId}`,
      customer: {
        name: failedPayment.customerName,
        contact: failedPayment.customerContact,
      },
      notify: { sms: true, email: false },
      reminder_enable: true,
    });
    return {
      outcome: "pending",
      note: `Payment link created (id: ${link.id}, short_url: ${link.short_url}). Awaiting customer action.`,
      paymentLinkId: link.id,
      paymentLinkUrl: link.short_url,
    };
  } catch (err) {
    // If live Razorpay Payment Link creation fails (e.g. missing/invalid
    // test keys during local dev), fall back to a clearly-labeled simulated
    // link so the demo flow still completes end-to-end.
    return {
      outcome: "pending",
      note: `Live Payment Link creation failed (${err.message}); simulated a payment link instead.`,
      paymentLinkId: `plink_SIMULATED_${Date.now()}`,
      paymentLinkUrl: null,
    };
  }
}

function executeEscalateHuman() {
  return {
    outcome: "pending",
    note: "Escalated to a human reviewer for manual follow-up.",
  };
}

function executeGiveUp() {
  return {
    outcome: "failed",
    note: "Marked unrecoverable — no further automated action will be taken.",
  };
}

/**
 * Executes the given bounded action against a failed payment.
 * @returns {object} { outcome, note, paymentLinkId?, paymentLinkUrl? }
 */
export async function executeAction(action, failedPayment) {
  switch (action) {
    case "retry_immediate":
      return executeRetry(failedPayment, { scheduled: false });
    case "retry_scheduled":
      return executeRetry(failedPayment, { scheduled: true });
    case "send_payment_link":
      return executeSendPaymentLink(failedPayment);
    case "escalate_human":
      return executeEscalateHuman();
    case "give_up":
      return executeGiveUp();
    default:
      throw new Error(`Unknown action: ${action}`);
  }
}

/**
 * Maps an executed action's outcome to the document-level status/fields
 * that should be updated on the FailedPayment record.
 */
export function resolveDocumentUpdate(action, outcome, failedPayment) {
  const update = {};

  if (outcome === "success") {
    update.status = "recovered";
    update.amountRecovered = failedPayment.amount;
  } else if (action === "give_up") {
    update.status = "unrecoverable";
    update.maxAttemptsReached = true;
  } else if (action === "escalate_human") {
    update.status = "escalated";
  } else {
    // retry failed, or a payment link is pending — stays open for a future cycle
    update.status = "open";
  }

  return update;
}
