import React, { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import { api } from "../api.js";

function rupees(paise) {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

const ACTION_LABELS = {
  retry_immediate: "Retry — Immediate",
  retry_scheduled: "Retry — Scheduled",
  send_payment_link: "Payment Link Sent",
  escalate_human: "Escalated to Human",
  give_up: "Marked Unrecoverable",
};

export default function CaseDetail() {
  const { id } = useParams();
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const p = await api.getPayment(id);
      setPayment(p);
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleProcess() {
    setBusy(true);
    try {
      await api.processOne(id);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !payment) return <div className="error-banner">{error}</div>;
  if (!payment) return <div className="loading">Loading case file…</div>;

  return (
    <div>
      <Link to="/cases" className="back-link">
        ← Back to case ledger
      </Link>

      {error && <div className="error-banner">{error}</div>}

      <div className="case-header">
        <div>
          <div className="customer">{payment.customerName}</div>
          <div className="sub">
            {payment.orderId} · {payment.customerContact} ·{" "}
            <span className={`badge status-${payment.status}`}>{payment.status}</span>
          </div>
        </div>
        <div className="amount">{rupees(payment.amount)}</div>
      </div>

      <div className="actions-row">
        <button
          className="btn"
          onClick={handleProcess}
          disabled={busy || payment.status !== "open"}
        >
          Run Agent Cycle
        </button>
        <span className="status-msg">
          {payment.attempts.length} of 3 attempts used
          {payment.status !== "open" ? ` — case is ${payment.status}` : ""}
        </span>
      </div>

      <div className="panel">
        <h2>Audit Trail</h2>
        {payment.attempts.length === 0 ? (
          <div className="empty-state">
            No attempts yet. Run the agent cycle to see its reasoning trail here.
          </div>
        ) : (
          <div className="timeline">
            {payment.attempts.map((a, idx) => (
              <div key={idx} className={`slip ${a.overrideNote ? "overridden" : ""}`}>
                <div className="slip-top">
                  <div>
                    <div className="slip-attempt-no">Attempt {a.attemptNumber}</div>
                    <div className="slip-action">{ACTION_LABELS[a.actionTaken] || a.actionTaken}</div>
                  </div>
                  <div className={`stamp ${a.outcome}`}>{a.outcome}</div>
                </div>
                <div className="slip-reasoning">{a.agentReasoning}</div>
                {a.overrideNote && (
                  <div className="slip-override">Bounded-rules override: {a.overrideNote}</div>
                )}
                <div className="slip-meta">{new Date(a.timestamp).toLocaleString("en-IN")}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel">
        <h2>Original Failure</h2>
        <div className="slip-reasoning">{payment.failureReason}</div>
      </div>
    </div>
  );
}
