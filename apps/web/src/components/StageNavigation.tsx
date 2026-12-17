import * as React from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Layout, Grid, LayoutDashboard, ClipboardList, Rocket } from "lucide-react";

const STAGES = [
  { key: "plan", label: "Plan", icon: Layout, route: "plan", id: 1 },
  { key: "explore", label: "Explore", icon: Grid, route: "explore", id: 8 },
  { key: "design", label: "Design", icon: LayoutDashboard, route: "design", id: 18 },
  { key: "review", label: "Review", icon: ClipboardList, route: "review", id: 33 },
  { key: "deliver", label: "Deliver", icon: Rocket, route: "deliver", id: 64 },
] as const;

export interface StageNavigationProps {
  projectId: string;
}

export const StageNavigation: React.FC<StageNavigationProps> = ({ projectId }) => {
  const location = useLocation();
  const currentStage = STAGES.find((s) => location.pathname.includes(`/${s.route}`));
  return (
    <nav className="lh-stages" aria-label="Workspace stages">
      {STAGES.map((stage) => {
        const isActive = currentStage?.key === stage.key;
        return (
          <NavLink
            key={stage.key}
            to={`/p/${projectId}/${stage.route}`}
            className={({ isActive: active }) =>
              `lh-stage-button ${active ? "lh-stage-button--active" : ""}`
            }
            aria-current={isActive ? "page" : undefined}
            title={stage.label}
          >
            <stage.icon size={16} aria-hidden="true" />
            <span className="lh-stage-label">{stage.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
};
