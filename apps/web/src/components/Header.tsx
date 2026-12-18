import * as React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Layout, Grid, LayoutDashboard, ClipboardList, Rocket, Settings, Menu } from "lucide-react";
import { ThemeToggle } from "./ThemeToggle";
import { ProjectSwitcher } from "./ProjectSwitcher";

const STAGES = [
  { key: "plan", label: "Plan", icon: Layout, route: "plan" },
  { key: "explore", label: "Explore", icon: Grid, route: "explore" },
  { key: "design", label: "Design", icon: LayoutDashboard, route: "design" },
  { key: "review", label: "Review", icon: ClipboardList, route: "review" },
  { key: "deliver", label: "Deliver", icon: Rocket, route: "deliver" },
] as const;

export interface HeaderProps {
  project: { id?: string; name: string; branch: string };
  theme: "light" | "dark";
  onThemeToggle: () => void;
  onProjectChange?: (projectId: string) => void;
  onOpenSidebar?: () => void;
  mobileMenuRef?: React.RefObject<HTMLButtonElement | null>;
  drawerId?: string;
  isSidebarOpen?: boolean;
  onOpenHelp?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  project,
  theme,
  onThemeToggle,
  onProjectChange,
  onOpenSidebar,
  mobileMenuRef,
  drawerId,
  isSidebarOpen = false,
  onOpenHelp,
}) => {
  const location = useLocation();
  const currentStage = STAGES.find((s) => location.pathname.includes(`/${s.route}`));
  const isProjects = location.pathname === "/projects" || location.pathname === "/projects/new";

  return (
    <header className="lh-header" aria-label="Top navigation">
      <div className="lh-header-brand">
        <NavLink to="/projects" className="lh-brand" aria-label="LayoutHero home">
          LayoutHero<span style={{ color: "var(--accent)" }}>.</span>
        </NavLink>
        {!isProjects && (
          <span className="lh-header-project">{project.name} <span className="lh-branch">/{project.branch}</span></span>
        )}
      </div>

      {!isProjects && (
        <nav className="lh-stages" aria-label="Workspace stages">
          {STAGES.map((stage) => {
            const isActive = currentStage?.key === stage.key;
            return (
              <NavLink
                key={stage.key}
                to={`/p/${encodeURIComponent(project.id ?? project.name)}/${stage.route}${stage.key === "design" ? "/overview" : ""}`}
                className={({ isActive: active }) =>
                  `lh-stage-button ${active ? "lh-stage-button--active" : ""}`
                }
                aria-current={isActive ? "page" : undefined}
                aria-label={stage.label}
              >
                <stage.icon size={16} aria-hidden="true" />
                <span className="lh-stage-label">{stage.label}</span>
              </NavLink>
            );
          })}
        </nav>
      )}

      <div className="lh-header-actions">
        {isProjects ? (
          <ProjectSwitcher project={project} onChange={onProjectChange} />
        ) : null}
        <ThemeToggle theme={theme} onToggle={onThemeToggle} />
        <NavLink to="/settings/connections" className="lh-icon-btn" aria-label="Integrations">
          <Settings size={18} />
        </NavLink>
        <button
          ref={mobileMenuRef}
          className="lh-icon-btn lh-mobile-menu"
          onClick={onOpenSidebar}
          aria-label="Open menu"
          aria-expanded={isSidebarOpen}
          aria-controls={drawerId}
        >
          <Menu size={18} />
        </button>
        {onOpenHelp && (
          <button
            className="lh-icon-btn lh-help-button"
            onClick={onOpenHelp}
            aria-label="Otwórz pomoc i skróty"
            aria-controls="help-drawer"
          >
            <span className="lh-sr-only">Pomoc</span>
            <span aria-hidden="true">?</span>
          </button>
        )}
      </div>
    </header>
  );
};
