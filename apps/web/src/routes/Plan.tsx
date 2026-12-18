import * as React from "react";

export const Plan: React.FC = () => {
  return (
    <div className="lh-route lh-plan">
      <h1>Plan</h1>
      <p className="lh-subtitle">Product brief, screen inventory, and traceability.</p>
      <div className="lh-plan-grid">
        <article className="lh-plan-card">
          <h3>Product brief</h3>
          <p>Draft requirements, scenarios, and acceptance criteria.</p>
        </article>
        <article className="lh-plan-card">
          <h3>Screen inventory</h3>
          <p>Search and link screens to frames.</p>
        </article>
        <article className="lh-plan-card">
          <h3>Traceability</h3>
          <p>Map requirements to frames and evidence.</p>
        </article>
      </div>
    </div>
  );
};
