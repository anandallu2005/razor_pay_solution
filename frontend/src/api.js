// In dev, Vite proxies /api -> localhost:4000 (see vite.config.js), so the
// relative path just works. In production the frontend and backend are
// deployed separately, so VITE_API_BASE must point at the live backend URL,
// e.g. https://recovery-agent-api.onrender.com/api
const BASE = import.meta.env.VITE_API_BASE || "/api";

async function handle(res) {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return res.json();
}

export const api = {
  listPayments: () => fetch(`${BASE}/payments`).then(handle),
  getPayment: (id) => fetch(`${BASE}/payments/${id}`).then(handle),
  seed: (count) =>
    fetch(`${BASE}/payments/seed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ count }),
    }).then(handle),
  processOne: (id) => fetch(`${BASE}/payments/${id}/process`, { method: "POST" }).then(handle),
  processBatch: () => fetch(`${BASE}/payments/process-batch`, { method: "POST" }).then(handle),
  metrics: () => fetch(`${BASE}/metrics`).then(handle),
};
