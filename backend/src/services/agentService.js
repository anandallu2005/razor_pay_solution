// Core AI differentiator for the project: given a failed payment and its
// attempt history, ask Claude to diagnose the failure and recommend a
// recovery action, then run that recommendation through a set of hard
// bounded rules in code. The LLM proposes; the code disposes. Every
// override is logged with an explanation so the audit trail stays honest.
import { GoogleGenerativeAI } from "@google/generative-ai";

const MODEL = "gemini-3.6-flash";
const MAX_TOTAL_ATTEMPTS = 3;

const VALID_CATEGORIES = [
  "insufficient_funds",
  "bank_timeout",
  "card_declined",
  "mandate_expired",
  "network_error",
  "unknown",
];

const VALID_ACTIONS = [
  "retry_immediate",
  "retry_scheduled",
  "send_payment_link",
  "escalate_human",
  "give_up",
];

let client = null;
function getClient() {
  if (!client) {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error("GEMINI_API_KEY is not set");
    }
    client = new GoogleGenerativeAI(process.env.GEMINI_API_KEY);
  }
  return client;
}

function buildPrompt(failedPayment, attemptHistory, attemptNumber) {
  const historyLines = attemptHistory.length
    ? attemptHistory
        .map(
          (a) =>
            `  Attempt ${a.attemptNumber}: action="${a.actionTaken}", outcome="${a.outcome}"${
              a.overrideNote ? ` (code override: ${a.overrideNote})` : ""
            }`
        )
        .join("\n")
    : "  (no prior attempts)";

  return `You are a payment recovery diagnosis assistant. Analyze this failed payment and recommend a next action.

Failure reason / error code: ${failedPayment.failureReason}
Amount: ${(failedPayment.amount / 100).toFixed(2)} ${failedPayment.currency}
This will be attempt number: ${attemptNumber}
Attempt history so far:
${historyLines}

Respond with ONLY a JSON object, no prose, no markdown fences, matching exactly this schema:
{
  "failure_category": "insufficient_funds | bank_timeout | card_declined | mandate_expired | network_error | unknown",
  "recommended_action": "retry_immediate | retry_scheduled | send_payment_link | escalate_human | give_up",
  "reasoning": "one to three sentences explaining the diagnosis and why this action fits",
  "confidence": "high | medium | low",
  "suggested_retry_delay_hours": 0
}`;
}

function parseAgentResponse(rawText) {
  // Defensive parse: strip markdown fences if the model added them anyway,
  // then validate every field against the allowed enums.
  let text = rawText.trim();
  text = text.replace(/^```json\s*/i, "").replace(/^```\s*/i, "").replace(/```\s*$/i, "");

  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    throw new Error(`Malformed JSON from model: ${err.message}`);
  }

  const {
    failure_category,
    recommended_action,
    reasoning,
    confidence,
    suggested_retry_delay_hours,
  } = parsed;

  if (!VALID_CATEGORIES.includes(failure_category)) {
    throw new Error(`Invalid failure_category: ${failure_category}`);
  }
  if (!VALID_ACTIONS.includes(recommended_action)) {
    throw new Error(`Invalid recommended_action: ${recommended_action}`);
  }
  if (typeof reasoning !== "string" || !reasoning.trim()) {
    throw new Error("Missing reasoning");
  }

  return {
    failureCategory: failure_category,
    recommendedAction: recommended_action,
    reasoning: reasoning.trim(),
    confidence: ["high", "medium", "low"].includes(confidence) ? confidence : "medium",
    suggestedRetryDelayHours:
      typeof suggested_retry_delay_hours === "number" ? suggested_retry_delay_hours : 0,
  };
}

async function callAgent(prompt) {
  const genAI = getClient();
  const model = genAI.getGenerativeModel({ model: MODEL });
  const result = await model.generateContent(prompt);
  const text = result.response.text();
  if (!text) throw new Error("No text content in Gemini response");
  return text;
}

/**
 * Applies the bounded, code-enforced rules on top of the LLM's recommendation.
 * Returns { action, overrideNote } — overrideNote is null if the LLM's
 * recommendation was accepted as-is.
 */
function applyBoundedRules({ recommendedAction, failureCategory, attemptNumber, attemptHistory }) {
  // Rule 1: hard cap on total attempts, independent of what the LLM says.
  if (attemptNumber > MAX_TOTAL_ATTEMPTS) {
    return {
      action: "give_up",
      overrideNote: `Attempt ${attemptNumber} exceeds the ${MAX_TOTAL_ATTEMPTS}-attempt cap; forced give_up regardless of model recommendation ("${recommendedAction}").`,
    };
  }

  const lastAttempt = attemptHistory[attemptHistory.length - 1];

  // Rule 2: no two consecutive immediate retries — the second one must be
  // scheduled or converted into a payment link instead.
  if (
    recommendedAction === "retry_immediate" &&
    lastAttempt &&
    lastAttempt.actionTaken === "retry_immediate"
  ) {
    return {
      action: "retry_scheduled",
      overrideNote:
        'Two consecutive retry_immediate calls are not allowed; downgraded to retry_scheduled.',
    };
  }

  // Rule 3: retrying a hard card decline past the first attempt is pointless
  // — route to a payment link instead so the customer can use another
  // instrument.
  if (
    failureCategory === "card_declined" &&
    attemptNumber > 1 &&
    (recommendedAction === "retry_immediate" || recommendedAction === "retry_scheduled")
  ) {
    return {
      action: "send_payment_link",
      overrideNote:
        "card_declined failures are not retried past the first attempt; forced send_payment_link so the customer can use a different payment method.",
    };
  }

  return { action: recommendedAction, overrideNote: null };
}

/**
 * Diagnoses a failed payment and decides the next recovery action.
 * @param {object} failedPayment - the FailedPayment mongoose doc (or plain object)
 * @param {Array}  attemptHistory - failedPayment.attempts so far
 * @returns {object} { failureCategory, action, reasoning, overrideNote, confidence, suggestedRetryDelayHours, attemptNumber }
 */
export async function diagnoseAndDecide(failedPayment, attemptHistory = []) {
  const attemptNumber = attemptHistory.length + 1;
  const prompt = buildPrompt(failedPayment, attemptHistory, attemptNumber);

  let llmResult;
  try {
    const rawText = await callAgent(prompt);
    llmResult = parseAgentResponse(rawText);
  } catch (err) {
    // Fail safe: if the model call or parse fails, don't crash the batch —
    // escalate to a human and record why.
    return {
      failureCategory: failedPayment.failureCategory || "unknown",
      action: "escalate_human",
      reasoning: `Agent call failed (${err.message}); escalating to a human reviewer as a safe default.`,
      overrideNote: `LLM call/parse error: ${err.message}`,
      confidence: "low",
      suggestedRetryDelayHours: 0,
      attemptNumber,
    };
  }

  const { action, overrideNote } = applyBoundedRules({
    recommendedAction: llmResult.recommendedAction,
    failureCategory: llmResult.failureCategory,
    attemptNumber,
    attemptHistory,
  });

  return {
    failureCategory: llmResult.failureCategory,
    action,
    reasoning: llmResult.reasoning,
    overrideNote,
    confidence: llmResult.confidence,
    suggestedRetryDelayHours: llmResult.suggestedRetryDelayHours,
    attemptNumber,
  };
}

export { MAX_TOTAL_ATTEMPTS };