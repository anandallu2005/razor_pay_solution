import React from "react";
import { Routes, Route, NavLink, useLocation } from "react-router-dom";
import Overview from "./pages/Overview.jsx";
import CaseList from "./pages/CaseList.jsx";
import CaseDetail from "./pages/CaseDetail.jsx";

export default function App() {
  const location = useLocation();

  return (
    <div className="app-shell">
      <header className="masthead">
        <div>
          <div className="kicker">Razorpay AI Buildathon — Track 3</div>
          <h1>Recovery Agent Ledger</h1>
        </div>
        <div className="masthead-meta">
          Bounded &amp; Explainable
          <br />
          Max 3 attempts / case
        </div>
      </header>

      <nav className="tabs">
        <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
          Overview
        </NavLink>
        <NavLink to="/cases" className={({ isActive }) => (isActive ? "active" : "")}>
          Case Ledger
        </NavLink>
      </nav>

      <Routes location={location}>
        <Route path="/" element={<Overview />} />
        <Route path="/cases" element={<CaseList />} />
        <Route path="/cases/:id" element={<CaseDetail />} />
      </Routes>
    </div>
  );
}
