import React, { useEffect, useState, useCallback } from "react";
import { api } from "../api.js";

const CATEGORY_LABELS = {
  insufficient_funds: "Insufficient funds",
  bank_timeout: "Bank timeout",
  card_declined: "Card declined",
  mandate_expired: "Mandate expired",
  network_error: "Network error",
  unknown: "Unknown",
};

function rupees(paise) {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

export default function Overview() {
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const load = useCallback(async () => {
    try {
      setError(null);
      const m = await api.metrics();
      setMetrics(m);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSeed() {
    setBusy(true);
    setStatusMsg("Seeding synthetic failed payments…");
    try {
      const result = await api.seed();
      setStatusMsg(`Seeded ${result.inserted} failed payments.`);
      await load();
    } catch (err) {
      setError(err.message);
      setStatusMsg("");
    } finally {
      setBusy(false);
    }
  }

  async function handleProcessBatch() {
    setBusy(true);
    setStatusMsg("Running agent cycle across all open cases…");
    try {
      const result = await api.processBatch();
      setStatusMsg(
        `Batch complete — processed ${result.processed} of ${result.totalOpenAtStart} open cases, recovered ${result.recovered}.`
      );
      await load();
    } catch (err) {
      setError(err.message);
      setStatusMsg("");
    } finally {
      setBusy(false);
    }
  }

  if (error && !metrics) {
    return <div className="error-banner">{error}</div>;
  }

  if (!metrics) {
    return <div className="loading">Loading ledger…</div>;
  }

  const maxCategoryTotal = Math.max(1, ...Object.values(metrics.byCategory).map((c) => c.total));

  return (
    <div>
      {error && <div className="error-banner">{error}</div>}

      <div className="stat-row">
        <div className="stat-cell">
          <div className="label">Recovery Rate</div>
          <div className="value hero">{metrics.recoveryRatePct}%</div>
        </div>
        <div className="stat-cell">
          <div className="label">Amount Recovered</div>
          <div className="value">{rupees(metrics.totalRecoveredAmountPaise)}</div>
        </div>
        <div className="stat-cell">
          <div className="label">Cases Processed</div>
          <div className="value">{metrics.totalProcessed}</div>
        </div>
        <div className="stat-cell">
          <div className="label">Total on Ledger</div>
          <div className="value">{metrics.totalPayments}</div>
        </div>
      </div>

      <div className="actions-row">
        <button className="btn" onClick={handleProcessBatch} disabled={busy}>
          Process Batch
        </button>
        <button className="btn secondary" onClick={handleSeed} disabled={busy}>
          Seed Synthetic Data
        </button>
        {statusMsg && <span className="status-msg">{statusMsg}</span>}
      </div>

      <div className="panel">
        <h2>Failure Category Breakdown</h2>
        {Object.keys(metrics.byCategory).length === 0 ? (
          <div className="empty-state">No cases yet — seed some synthetic data to begin.</div>
        ) : (
          <table className="category-table">
            <thead>
              <tr>
                <th>Category</th>
                <th>Total</th>
                <th>Recovered</th>
                <th>₹ Recovered</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(metrics.byCategory).map(([cat, stats]) => (
                <tr key={cat}>
                  <td className="cat-name">{CATEGORY_LABELS[cat] || cat}</td>
                  <td>{stats.total}</td>
                  <td>{stats.recovered}</td>
                  <td>{rupees(stats.amountRecovered)}</td>
                  <td>
                    <span
                      className="bar-track"
                      style={{ width: 100 }}
                    >
                      <span
                        className="bar-fill"
                        style={{ width: `${(stats.total / maxCategoryTotal) * 100}%` }}
                      />
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="panel">
        <h2>Status Breakdown</h2>
        <table className="category-table">
          <thead>
            <tr>
              <th>Status</th>
              <th>Count</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(metrics.byStatus).map(([status, count]) => (
              <tr key={status}>
                <td className="cat-name">
                  <span className={`badge status-${status}`}>{status}</span>
                </td>
                <td>{count}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
