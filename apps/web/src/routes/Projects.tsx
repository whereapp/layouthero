import * as React from "react";
import { Link } from "react-router-dom";
import { Button } from "../components/Button";

export const Projects: React.FC = () => {
  return (
    <div className="lh-route lh-projects">
      <div className="lh-projects-hero">
        <h1>Projects</h1>
        <p>Pick up where you left off. Local-first — no account or AI required.</p>
        <div className="lh-projects-actions">
          <Link to="/projects/new"><Button variant="primary">Create project</Button></Link>
          <Link to="/projects"><Button variant="ghost">Import a design</Button></Link>
        </div>
      </div>

      <h2 className="lh-section-title">Recent projects</h2>
      <div className="lh-projects-list">
        <article className="lh-project-card">
          <div className="lh-project-preview">◇</div>
          <div className="lh-project-info">
            <h3>Forma</h3>
            <p>Personal finance · 12 screens · edited today</p>
          </div>
          <Link to="/p/Forma/design/overview"><Button variant="ghost">Open project</Button></Link>
        </article>
        <article className="lh-project-card">
          <div className="lh-project-preview">◇</div>
          <div className="lh-project-info">
            <h3>Atlas</h3>
            <p>Travel planning · 8 screens · local</p>
          </div>
          <Link to="/p/Atlas/design/overview"><Button variant="ghost">Open project</Button></Link>
        </article>
      </div>
    </div>
  );
};

export const NewProject: React.FC = () => {
  return (
    <div className="lh-route lh-projects">
      <h1>New project</h1>
      <p>Create a blank project or start from a template.</p>
      <form className="lh-new-project-form">
        <div className="lh-field">
          <label htmlFor="project-name">Project name</label>
          <input id="project-name" type="text" defaultValue="My project" required />
        </div>
        <div className="lh-field">
          <label htmlFor="platform">Platform</label>
          <select id="platform">
            <option>Mobile application</option>
            <option>Web application</option>
            <option>Desktop application</option>
          </select>
        </div>
        <div className="lh-field">
          <label htmlFor="starter">Starting point</label>
          <select id="starter">
            <option>Blank canvas</option>
            <option>Product brief</option>
            <option>Design system</option>
          </select>
        </div>
        <div className="lh-form-actions">
          <Button variant="ghost" type="button">Cancel</Button>
          <Button variant="primary" type="submit">Create project</Button>
        </div>
      </form>
      <p className="lh-hint">
        Local authoring does not require an account or AI. AI and provider
        connections are optional and configured later in Settings.
      </p>
    </div>
  );
};
