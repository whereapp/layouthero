import * as React from "react";

export interface EditorDialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  onKeyDown?: (event: React.KeyboardEvent<HTMLDivElement>) => void;
}

function focusable(root: HTMLElement): HTMLElement[] {
  return Array.from(
    root.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]"),
  ).filter(
    (element) =>
      element.tabIndex >= 0 &&
      !element.matches(":disabled") &&
      !element.closest("[hidden], [inert]"),
  );
}

export const EditorDialog: React.FC<EditorDialogProps> = ({ open, title, onClose, children, onKeyDown }) => {
  const dialogRef = React.useRef<HTMLDivElement>(null);
  const onCloseRef = React.useRef(onClose);
  const onKeyDownRef = React.useRef(onKeyDown);
  onCloseRef.current = onClose;
  onKeyDownRef.current = onKeyDown;

  React.useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLElement>("[data-autofocus]")?.focus();

    const trap = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !dialog) return;
      const items = focusable(dialog);
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!first || !dialog.contains(active)) {
        event.preventDefault();
        (first ?? dialog).focus();
        return;
      }
      if (event.shiftKey && active === first) {
        event.preventDefault();
        (last ?? dialog).focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        (first ?? dialog).focus();
      }
    };
    document.addEventListener("keydown", trap);
    return () => {
      document.removeEventListener("keydown", trap);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [open]);

  if (!open) return null;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onCloseRef.current();
      return;
    }
    onKeyDownRef.current?.(event);
  };

  return (
    <>
      <div className="lh-editor-backdrop" onClick={() => onCloseRef.current()} />
      <div
        ref={dialogRef}
        className="lh-editor-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        {children}
      </div>
    </>
  );
};
