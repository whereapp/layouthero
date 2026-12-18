import * as React from "react";
import { matchPath, Outlet, useLocation } from "react-router-dom";
import { Header } from "./Header";
import { ProjectNavigation, Sidebar } from "./Sidebar";
import { Drawer } from "./Drawer";

interface ShellProps {
  project: { id?: string; name: string; branch: string };
  theme: "light" | "dark";
  onThemeToggle: () => void;
  onProjectChange?: (projectId: string) => void;
  onOpenHelp?: () => void;
  children?: React.ReactNode;
}

export const Shell: React.FC<ShellProps> = ({
  project,
  theme,
  onThemeToggle,
  onProjectChange = () => {},
  onOpenHelp,
  children,
}) => {
  const location = useLocation();
  const projectId = matchPath("/p/:projectId/*", location.pathname)?.params.projectId;
  const activeProject = projectId ? { ...project, id: projectId } : project;
  const isProjects = location.pathname === "/projects" || location.pathname === "/projects/new";
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const mobileMenuRef = React.useRef<HTMLButtonElement>(null);
  const drawerId = "mobile-drawer";
  const closeSidebar = React.useCallback(() => setSidebarOpen(false), []);

  return (
    <div className="lh-shell">
      {!isProjects && (
        <Header
          project={activeProject}
          theme={theme}
          onThemeToggle={onThemeToggle}
          onProjectChange={onProjectChange}
          onOpenSidebar={() => setSidebarOpen(true)}
          mobileMenuRef={mobileMenuRef}
          drawerId={drawerId}
          isSidebarOpen={sidebarOpen}
          onOpenHelp={onOpenHelp}
        />
      )}
      <div className="lh-body">
        {!isProjects && (
          <Sidebar />
        )}
        <main className="lh-main" id="main" tabIndex={-1} data-testid="shell-main">
          {children ?? <Outlet context={{ project: activeProject }} />}
        </main>
      </div>
      <Drawer
        isOpen={sidebarOpen && !isProjects}
        onClose={closeSidebar}
        title="Projects"
        triggerRef={mobileMenuRef}
        drawerId={drawerId}
      >
        <ProjectNavigation onNavigate={closeSidebar} />
      </Drawer>
    </div>
  );
};
