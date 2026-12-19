import * as React from "react";
import type { CanvasActions } from "../canvas/CanvasViewport.tsx";
import type { CanvasTool } from "../canvas/types.ts";
import { Button } from "../components/Button.tsx";
import {
  buildEditorCommands,
  commandForShortcut,
  formatShortcut,
  matchEditorShortcut,
  type EditorCommand,
} from "./commands.ts";
import { CommandPalette } from "./CommandPalette.tsx";
import { HistoryDialog } from "./HistoryDialog.tsx";
import { isIsolatedKeyEvent } from "./inputGuard.ts";
import type { EditorSession } from "./useEditorSession.ts";
import type { ClipboardCommandActions } from "./useClipboard.tsx";

export interface EditorChromeProps {
  editor: EditorSession;
  canEdit: boolean;
  selectionCount: number;
  canvasReady: boolean;
  tool: CanvasTool;
  onTool: (tool: CanvasTool) => void;
  canvasActions: React.RefObject<CanvasActions | null>;
  onOpenCopyProject?: (projectId: string, pageId: string) => void;
  clipboard?: ClipboardCommandActions;
}

function focusLayers() {
  const tree = document.querySelector<HTMLElement>('aside[aria-label="Layers"] [role="tree"]');
  const panel = document.querySelector<HTMLElement>('aside[aria-label="Layers"]');
  (tree ?? panel)?.focus();
}

function focusInspector() {
  const panel = document.querySelector<HTMLElement>('aside[aria-label="Inspector"]');
  const field = panel?.querySelector<HTMLElement>("textarea, input, button");
  (field ?? panel)?.focus();
}

export const EditorChrome: React.FC<EditorChromeProps> = ({
  editor,
  canEdit,
  selectionCount,
  canvasReady,
  tool,
  onTool,
  canvasActions,
  onOpenCopyProject,
  clipboard,
}) => {
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const editorRef = React.useRef(editor);
  const suspendedRef = React.useRef(false);
  const commandsRef = React.useRef<EditorCommand[]>([]);
  editorRef.current = editor;
  suspendedRef.current = paletteOpen || historyOpen;

  const commands = buildEditorCommands(
    {
      canEdit,
      canUndo: editor.canUndo,
      canRedo: editor.canRedo,
      dirty: editor.storage?.dirty === true,
      saving: editor.storage?.status === "saving",
      selectionCount,
      canvasReady,
      tool,
    },
    {
      setTool: onTool,
      undo: () => editor.undo(),
      redo: () => editor.redo(),
      save: () => editor.save(),
      openHistory: () => {
        setPaletteOpen(false);
        setHistoryOpen(true);
      },
      openPalette: () => setPaletteOpen(true),
      deleteSelection: () => canvasActions.current?.deleteSelection(),
      zoomIn: () => canvasActions.current?.zoomIn(),
      zoomOut: () => canvasActions.current?.zoomOut(),
      fitPage: () => canvasActions.current?.fitPage(),
      fitSelection: () => canvasActions.current?.fitSelection(),
      focusLayers,
      focusInspector,
      copy: clipboard?.copy,
      paste: clipboard?.paste,
      pasteInPlace: clipboard?.pasteInPlace,
      copyStyle: clipboard?.copyStyle,
      pasteStyle: clipboard?.pasteStyle,
    },
  );
  commandsRef.current = commands;

  React.useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (suspendedRef.current || isIsolatedKeyEvent(event)) return;
      const shortcut = matchEditorShortcut(event);
      if (!shortcut) return;
      const found = commandForShortcut(commandsRef.current, shortcut);
      if (!found) return;
      if (found === "conflict") {
        event.preventDefault();
        editorRef.current.notify(
          `Skrót ${formatShortcut(shortcut) ?? shortcut} jest przypisany więcej niż jednemu poleceniu.`,
        );
        return;
      }
      if (!found.available) {
        event.preventDefault();
        editorRef.current.notify(found.unavailableReason ?? "Polecenie jest niedostępne.");
        return;
      }
      // Let the native paste event reach the clipboard handler (it carries images/files).
      if (found.id === "paste") return;
      event.preventDefault();
      found.run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="compact"
        disabled={!editor.canUndo}
        title={editor.canUndo ? (formatShortcut("Mod+Z") ?? "") : "Nie ma nic do cofnięcia."}
        aria-keyshortcuts="Control+Z"
        onClick={() => editor.undo()}
      >
        Cofnij
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="compact"
        disabled={!editor.canRedo}
        title={editor.canRedo ? (formatShortcut("Mod+Shift+Z") ?? "") : "Nie ma nic do ponowienia."}
        aria-keyshortcuts="Control+Shift+Z"
        onClick={() => editor.redo()}
      >
        Ponów
      </Button>
      <Button type="button" variant="ghost" size="compact" onClick={() => setHistoryOpen(true)}>
        Historia
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="compact"
        aria-keyshortcuts="Control+K"
        onClick={() => setPaletteOpen(true)}
      >
        Polecenia
      </Button>
      {editor.conflict && !paletteOpen && !historyOpen ? (
        <p className="lh-projects-banner lh-editor-alert" role="alert">{editor.conflict}</p>
      ) : null}
      {editor.notice && !paletteOpen && !historyOpen ? (
        <p className="lh-editor-note" role="status">{editor.notice}</p>
      ) : null}
      <CommandPalette open={paletteOpen} commands={commands} onClose={() => setPaletteOpen(false)} />
      <HistoryDialog
        open={historyOpen}
        editor={editor}
        onClose={() => setHistoryOpen(false)}
        onOpenCopyProject={onOpenCopyProject}
      />
    </>
  );
};
