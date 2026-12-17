import * as React from "react";
import { NavLink, useLocation } from "react-router-dom";

const SIDEBAR_ITEMS = [
  { key: "recent", label: "Recent projects", route: "/projects" },
  { key: "all", label: "All projects", route: "/projects" },
  { key: "templates", label: "Templates", route: "/projects" },
  { key: "settings", label: "Settings", route: "/settings/preferences" },
  { key: "help", label: "Help", route: "/projects" },
] as const;

export interface SidebarProps {
  onClose?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({ onClose }) => {
  const location = useLocation();
  return (
    <aside className="lh-sidebar" aria-label="Projects sidebar">
      <div className="lh-sidebar-head">
        <h2 className="lh-sidebar-title">Projects</h2>
        {onClose && (
          <button className="lh-sidebar-close" onClick={onClose} aria-label="Close sidebar">
            ✕
          </button>
        )}
      </div>
      <nav className="lh-sidebar-nav">
        {SIDEBAR_ITEMS.map((item) => {
          const isActive = location.pathname === item.route || location.pathname.startsWith(item.route + "/");
          return (
            <NavLink
              key={item.key}
              to={item.route}
              className={({ isActive: active }) => `lh-sidebar-item ${active ? "lh-sidebar-item--active" : ""}`}
              aria-current={isActive ? "page" : undefined}
            >
              {item.label}
            </NavLink>
          );
        })}
      </nav>
    </aside>
  );
};
