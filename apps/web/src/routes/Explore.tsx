import * as React from "react";

export const Explore: React.FC = () => {
  return (
    <div className="lh-route lh-explore">
      <h1>Explore</h1>
      <p className="lh-subtitle">Compare design directions side by side.</p>
      <div className="lh-explore-grid">
        <article className="lh-direction-card">
          <div className="lh-direction-preview">◇</div>
          <h3>Editorial</h3>
          <p>Balance-focused direction for general audiences.</p>
        </article>
        <article className="lh-direction-card">
          <div className="lh-direction-preview">◇</div>
          <h3>Data-first</h3>
          <p>Analytics-dense layout for power users.</p>
        </article>
        <article className="lh-direction-card">
          <div className="lh-direction-preview">◇</div>
          <h3>Guided</h3>
          <p>Goal-oriented flow for beginners.</p>
        </article>
      </div>
    </div>
  );
};
