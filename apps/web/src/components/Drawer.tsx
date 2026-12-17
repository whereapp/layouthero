import * as React from "react";

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
}

export const Drawer: React.FC<DrawerProps> = ({ isOpen, onClose, title, children }) => {
  if (!isOpen) return null;
  return (
    <>
      <div className="lh-drawer-backdrop" onClick={onClose} />
      <div className="lh-drawer" role="dialog" aria-modal="true" aria-label={title}>
        <div className="lh-drawer-header">
          <h2 className="lh-drawer-title">{title}</h2>
          <button className="lh-drawer-close" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="lh-drawer-content">{children}</div>
      </div>
    </>
  );
};
