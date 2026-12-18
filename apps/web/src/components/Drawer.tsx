import * as React from "react";

export interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  triggerRef?: React.RefObject<HTMLElement | null>;
  drawerId?: string;
}

export const Drawer: React.FC<DrawerProps> = ({
  isOpen,
  onClose,
  title,
  children,
  triggerRef,
  drawerId = "mobile-drawer",
}) => {
  const drawerRef = React.useRef<HTMLDivElement>(null);
  const contentRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const drawer = drawerRef.current;
    if (!isOpen || !drawer) return;

    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    const getFocusable = (root: HTMLElement) =>
      Array.from(root.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, textarea, [tabindex]',
      )).filter((element) => element.tabIndex >= 0 && !element.matches(":disabled") &&
        !element.closest("[hidden], [inert]"));

    const frame = requestAnimationFrame(() => {
      const preferred = contentRef.current?.querySelector<HTMLElement>("[data-autofocus]");
      const firstInContent = preferred ?? (contentRef.current && getFocusable(contentRef.current)[0]);
      (firstInContent || getFocusable(drawer)[0] || drawer).focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab") return;

      const focusable = getFocusable(drawer);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!first || !drawer.contains(active) || active === drawer ||
          (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        ((event.shiftKey ? last : first) ?? drawer).focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    document.body.style.overflow = "hidden";

    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      const trigger = triggerRef?.current ?? previousFocus;
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [isOpen, onClose, triggerRef]);

  if (!isOpen) return null;

  return (
    <>
      <div className="lh-drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <div
        ref={drawerRef}
        id={drawerId}
        className="lh-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
      >
        <div className="lh-drawer-header">
          <h2 className="lh-drawer-title">{title}</h2>
          <button
            className="lh-drawer-close"
            onClick={onClose}
            aria-label={`Close ${title}`}
          >
            ✕
          </button>
        </div>
        <div ref={contentRef} className="lh-drawer-content">{children}</div>
      </div>
    </>
  );
};
