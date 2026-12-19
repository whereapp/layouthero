import * as React from "react";
import { worldToScreen } from "./camera.ts";
import type { Camera, Rect } from "./types.ts";

export interface InlineTextEditorProps {
  nodeId: string;
  nodeName: string;
  pageId: string;
  initialText: string;
  fontSize: number;
  rect: Rect;
  camera: Camera;
  onCommit: (characters: string) => void;
  onCancel: () => void;
}

/**
 * Local draft editor for an existing text layer on the canvas.
 * Typing, paste and IME only change local state. A single explicit commit
 * (button or Control/Cmd+Enter) hands the final characters to the canvas owner.
 */
export const InlineTextEditor: React.FC<InlineTextEditorProps> = ({
  nodeId,
  nodeName,
  pageId,
  initialText,
  fontSize,
  rect,
  camera,
  onCommit,
  onCancel,
}) => {
  const [draft, setDraft] = React.useState(initialText);
  const [composing, setComposing] = React.useState(false);
  const composingRef = React.useRef(false);
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const textareaId = React.useId();

  React.useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    const end = textarea.value.length;
    try {
      textarea.setSelectionRange(end, end);
    } catch {
      // Some test environments do not implement selection ranges.
    }
  }, []);

  const origin = worldToScreen(camera, rect.x, rect.y);
  const scaledWidth = Math.max(1, rect.width * camera.zoom);
  const scaledHeight = Math.max(1, rect.height * camera.zoom);
  const scaledFont = Math.max(1, fontSize * camera.zoom);

  const currentValue = () => textareaRef.current?.value ?? draft;

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    event.stopPropagation();
    if (composingRef.current || event.nativeEvent.isComposing || event.keyCode === 229) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      onCancel();
      return;
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      onCommit(currentValue());
    }
  };

  const handleBlur = (event: React.FocusEvent<HTMLTextAreaElement>) => {
    if (composingRef.current) return;
    const next = event.relatedTarget as Node | null;
    if (next && rootRef.current?.contains(next)) return;
    onCancel();
  };

  return (
    <div
      ref={rootRef}
      className="lh-canvas-inline-editor"
      data-inline-editor="true"
      data-inline-editor-id={nodeId}
      data-inline-editor-page={pageId}
      data-inline-editor-world={`${rect.x},${rect.y},${rect.width},${rect.height}`}
      data-inline-editor-camera={`${camera.x},${camera.y},${camera.zoom}`}
      style={{
        left: origin.x,
        top: origin.y,
        width: scaledWidth,
        minHeight: scaledHeight,
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => event.stopPropagation()}
      onKeyUp={(event) => event.stopPropagation()}
    >
      <label className="lh-canvas-inline-label" htmlFor={textareaId}>
        Edytuj tekst: {nodeName}
      </label>
      <textarea
        ref={textareaRef}
        id={textareaId}
        className="lh-canvas-inline-textarea"
        aria-keyshortcuts="Control+Enter Escape"
        value={draft}
        rows={Math.max(2, Math.ceil(scaledHeight / Math.max(1, scaledFont * 1.25)))}
        style={{
          fontSize: `${scaledFont}px`,
          lineHeight: 1.25,
          minHeight: Math.max(24, scaledHeight - 24),
        }}
        onChange={(event) => setDraft(event.currentTarget.value)}
        onCompositionStart={() => {
          composingRef.current = true;
          setComposing(true);
        }}
        onCompositionUpdate={() => {
          composingRef.current = true;
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          setComposing(false);
          setDraft(event.currentTarget.value);
        }}
        onKeyDown={handleKeyDown}
        onKeyUp={(event) => event.stopPropagation()}
        onBlur={handleBlur}
        spellCheck={false}
      />
      <div className="lh-canvas-inline-actions">
        <button
          type="button"
          className="lh-button lh-button--primary lh-button--compact"
          onClick={() => onCommit(currentValue())}
          disabled={composing}
          aria-keyshortcuts="Control+Enter"
        >
          Zatwierdź tekst
        </button>
        <button
          type="button"
          className="lh-button lh-button--ghost lh-button--compact"
          onClick={onCancel}
        >
          Anuluj
        </button>
      </div>
    </div>
  );
};
