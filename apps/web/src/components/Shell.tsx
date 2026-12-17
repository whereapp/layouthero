import * as React from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Header } from "./Header";
import { Sidebar } from "./Sidebar";
import { Drawer } from "./Drawer";

interface ShellProps {
  project: { name: string; branch: string };
  theme: "light" | "dark";
  onThemeToggle: () => void;
  onProjectChange?: (projectId: string) => void;
  children?: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({
  project,
  theme,
  onThemeToggle,
  onProjectChange = () => {},
  children,
}) => {
  const location = useLocation();
  const isProjects = location.pathname === "/projects" || location.pathname === "/projects/new";
  const [sidebarOpen, setSidebarOpen] = React.useState(false);

  return (
    <div className="lh-shell">
      {!isProjects && (
        <Header
          project={project}
          theme={theme}
          onThemeToggle={onThemeToggle}
          onProjectChange={onProjectChange}
          onOpenSidebar={() => setSidebarOpen(true)}
        />
      )}
      <div className="lh-body">
        {!isProjects && (
          <Sidebar onClose={() => setSidebarOpen(false)} />
        )}
        <main className="lh-main" id="main" tabIndex={-1} data-testid="shell-main">
          {children ?? <Outlet context={{ project }} />}
        </main>
      </div>
      <Drawer
        isOpen={sidebarOpen && !isProjects}
        onClose={() => setSidebarOpen(false)}
        title="Projects"
      >
        <p className="visually-hidden">Use the sidebar to navigate between projects.</p>
      </Drawer>
    </div>
  );
};
