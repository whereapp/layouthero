import { NavLink } from "react-router-dom";

export function ProjectNavigation({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav className="lh-sidebar-nav" aria-label="Project navigation">
      <NavLink to="/projects" end onClick={onNavigate} className="lh-sidebar-item">
        All projects
      </NavLink>
      <NavLink to="/settings/preferences" onClick={onNavigate} className="lh-sidebar-item">
        Settings
      </NavLink>
    </nav>
  );
}

export function Sidebar() {
  return (
    <aside className="lh-sidebar" aria-label="Projects sidebar">
      <div className="lh-sidebar-head">
        <h2 className="lh-sidebar-title">Projects</h2>
      </div>
      <ProjectNavigation />
    </aside>
  );
}
