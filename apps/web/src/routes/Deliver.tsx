import * as React from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/Button";

export const Deliver: React.FC = () => {
  return (
    <div className="lh-route lh-deliver">
      <h1>Deliver</h1>
      <p className="lh-subtitle">Inspect nodes, map components, and export artifacts.</p>
      <div className="lh-deliver-grid">
        <article className="lh-deliver-card">
          <h3>Inspect & code</h3>
          <p>Node dimensions, layout, tokens, and code mapping.</p>
          <Link to="/p/Forma/deliver"><Button variant="ghost">Inspect node</Button></Link>
        </article>
        <article className="lh-deliver-card">
          <h3>Export</h3>
          <p>HTML/CSS, React, or SVG from the exact revision.</p>
          <Link to="/p/Forma/deliver"><Button variant="ghost">Export artifact</Button></Link>
        </article>
        <article className="lh-deliver-card">
          <h3>Diagnostics</h3>
          <p>Unsupported fields and conversion loss report.</p>
          <Link to="/p/Forma/deliver"><Button variant="ghost">View diagnostics</Button></Link>
        </article>
      </div>
    </div>
  );
};
