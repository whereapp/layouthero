import * as React from "react";
import { Button } from "./Button";
import { useLocation } from "react-router-dom";

export interface ProjectSwitcherProps {
  project: { name: string; branch: string };
  onChange?: (projectId: string) => void;
}

export const ProjectSwitcher: React.FC<ProjectSwitcherProps> = ({ project, onChange }) => {
  const location = useLocation();
  const isProjects = location.pathname === "/projects" || location.pathname === "/projects/new";
  return (
    <div className="lh-project-switcher" role="group" aria-label="Project switcher">
      <Button variant="ghost" size="compact" disabled={isProjects} onClick={() => onChange?.("")}>
        {project.name} <span className="lh-branch">/{project.branch}</span>
      </Button>
    </div>
  );
};
