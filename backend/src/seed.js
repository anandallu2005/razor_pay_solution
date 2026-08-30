// Generates 40-60 realistic failed-payment records so the agent has a
// meaningful batch to work on even before/without live Razorpay traffic.
import "dotenv/config";
import mongoose from "mongoose";
import { connectDB } from "./db.js";
import { FailedPayment } from "./models/FailedPayment.js";

const FIRST_NAMES = [
  "Aarav", "Vivaan", "Aditya", "Vihaan", "Arjun", "Sai", "Reyansh", "Krishna",
  "Ishaan", "Rohan", "Ananya", "Diya", "Saanvi", "Aadhya", "Kavya", "Myra",
  "Anika", "Pari", "Riya", "Sara",
];
const LAST_NAMES = [
  "Sharma", "Verma", "Iyer", "Reddy", "Nair", "Gupta", "Menon", "Rao",
  "Kulkarni", "Patel", "Singh", "Das", "Chatterjee", "Pillai", "Joshi",
];

const FAILURE_REASONS = {
  insufficient_funds: [
    "BAD_1: Insufficient balance in customer account",
    "Payment failed - insufficient funds",
  ],
  bank_timeout: [
    "GATEWAY_TIMEOUT: Issuing bank did not respond in time",
    "TIMEOUT_ERROR: Bank server timed out during authorization",
  ],
  card_declined: [
    "CARD_DECLINED_BY_ISSUER: Do not honor",
    "CARD_DECLINED: Issuer declined the transaction",
  ],
  mandate_expired: [
    "UPI_MANDATE_EXPIRED: Registered mandate has lapsed",
    "MANDATE_INACTIVE: e-mandate no longer active",
  ],
  network_error: [
    "NETWORK_ERROR: Connection reset during payment processing",
    "NPCI_UNAVAILABLE: UPI network unreachable",
  ],
  unknown: [
    "GENERIC_DECLINE: Transaction could not be completed",
    "UNKNOWN_ERROR: Payment failed for an unspecified reason",
  ],
};

const CATEGORIES = Object.keys(FAILURE_REASONS);

function randomInt(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomChoice(arr) {
  return arr[randomInt(0, arr.length - 1)];
}

function randomAmountPaise() {
  // ₹100 - ₹50,000 in paise, biased toward smaller everyday amounts
  const rupees = Math.random() < 0.7 ? randomInt(100, 5000) : randomInt(5000, 50000);
  return rupees * 100;
}

function randomPastTimestamp(daysBack = 14) {
  const now = Date.now();
  const ms = randomInt(0, daysBack * 24 * 60 * 60 * 1000);
  return new Date(now - ms);
}

function randomContact() {
  return `9${randomInt(100000000, 999999999)}`;
}

function makeRecord(i) {
  const category = randomChoice(CATEGORIES);
  const reason = randomChoice(FAILURE_REASONS[category]);
  const name = `${randomChoice(FIRST_NAMES)} ${randomChoice(LAST_NAMES)}`;
  const createdAt = randomPastTimestamp(14);

  return {
    paymentId: `pay_SEED${Date.now().toString(36)}${i}`,
    orderId: `order_SEED${Date.now().toString(36)}${i}`,
    customerName: name,
    customerContact: randomContact(),
    amount: randomAmountPaise(),
    currency: "INR",
    failureReason: reason,
    failureCategory: category,
    createdAt,
    attempts: [],
    status: "open",
    amountRecovered: 0,
    maxAttemptsReached: false,
  };
}

export async function seedDatabase({ count } = {}) {
  const n = count || randomInt(40, 60);
  const records = Array.from({ length: n }, (_, i) => makeRecord(i));
  const inserted = await FailedPayment.insertMany(records);
  return inserted;
}

// Allow running directly: `npm run seed`
const isMain = process.argv[1] && process.argv[1].endsWith("seed.js");
if (isMain) {
  (async () => {
    await connectDB();
    const inserted = await seedDatabase();
    console.log(`[seed] inserted ${inserted.length} failed payments`);
    await mongoose.disconnect();
    process.exit(0);
  })().catch((err) => {
    console.error("[seed] failed:", err);
    process.exit(1);
  });
}
