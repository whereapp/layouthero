import * as React from "react";

export const Deliver: React.FC = () => {
  return (
    <div className="lh-route lh-deliver">
      <h1>Deliver</h1>
      <p className="lh-subtitle">Inspect nodes, map components, and export artifacts.</p>
      <div className="lh-deliver-grid">
        <article className="lh-deliver-card">
          <h3>Inspect & code</h3>
          <p>Node dimensions, layout, tokens, and code mapping.</p>
        </article>
        <article className="lh-deliver-card">
          <h3>Export</h3>
          <p>HTML/CSS, React, or SVG from the exact revision.</p>
        </article>
        <article className="lh-deliver-card">
          <h3>Diagnostics</h3>
          <p>Unsupported fields and conversion loss report.</p>
        </article>
      </div>
    </div>
  );
};
