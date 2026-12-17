import * as React from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/Button";

export const Plan: React.FC = () => {
  return (
    <div className="lh-route lh-plan">
      <h1>Plan</h1>
      <p className="lh-subtitle">Product brief, screen inventory, and traceability.</p>
      <div className="lh-plan-grid">
        <article className="lh-plan-card">
          <h3>Product brief</h3>
          <p>Draft requirements, scenarios, and acceptance criteria.</p>
          <Link to="/p/Forma/plan"><Button variant="ghost">Edit brief</Button></Link>
        </article>
        <article className="lh-plan-card">
          <h3>Screen inventory</h3>
          <p>Search and link screens to frames.</p>
          <Link to="/p/Forma/plan"><Button variant="ghost">View inventory</Button></Link>
        </article>
        <article className="lh-plan-card">
          <h3>Traceability</h3>
          <p>Map requirements to frames and evidence.</p>
          <Link to="/p/Forma/plan"><Button variant="ghost">Open matrix</Button></Link>
        </article>
      </div>
    </div>
  );
};
