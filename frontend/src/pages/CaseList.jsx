import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api.js";

function rupees(paise) {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

const CATEGORY_LABELS = {
  insufficient_funds: "Insufficient funds",
  bank_timeout: "Bank timeout",
  card_declined: "Card declined",
  mandate_expired: "Mandate expired",
  network_error: "Network error",
  unknown: "Unknown",
};

export default function CaseList() {
  const [payments, setPayments] = useState(null);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  useEffect(() => {
    api
      .listPayments()
      .then(setPayments)
      .catch((err) => setError(err.message));
  }, []);

  if (error) return <div className="error-banner">{error}</div>;
  if (!payments) return <div className="loading">Loading case ledger…</div>;

  if (payments.length === 0) {
    return (
      <div className="empty-state">
        No cases on the ledger yet. Head to Overview and seed some synthetic data.
      </div>
    );
  }

  return (
    <div className="panel">
      <h2>All Cases ({payments.length})</h2>
      <table className="case-table">
        <thead>
          <tr>
            <th>Customer</th>
            <th>Amount</th>
            <th>Category</th>
            <th>Status</th>
            <th>Attempts</th>
          </tr>
        </thead>
        <tbody>
          {payments.map((p) => (
            <tr key={p._id} onClick={() => navigate(`/cases/${p._id}`)}>
              <td>{p.customerName}</td>
              <td className="amount-cell">{rupees(p.amount)}</td>
              <td>{CATEGORY_LABELS[p.failureCategory] || p.failureCategory}</td>
              <td>
                <span className={`badge status-${p.status}`}>{p.status}</span>
              </td>
              <td>{p.attempts.length}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
