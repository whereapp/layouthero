import * as React from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/Button";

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
          <Link to="/p/Forma/explore"><Button variant="ghost">Select direction</Button></Link>
        </article>
        <article className="lh-direction-card">
          <div className="lh-direction-preview">◇</div>
          <h3>Data-first</h3>
          <p>Analytics-dense layout for power users.</p>
          <Link to="/p/Forma/explore"><Button variant="ghost">Select direction</Button></Link>
        </article>
        <article className="lh-direction-card">
          <div className="lh-direction-preview">◇</div>
          <h3>Guided</h3>
          <p>Goal-oriented flow for beginners.</p>
          <Link to="/p/Forma/explore"><Button variant="ghost">Select direction</Button></Link>
        </article>
      </div>
    </div>
  );
};
