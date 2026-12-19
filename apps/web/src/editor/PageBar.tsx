import * as React from "react";
import type { ApplyResult, CommandResult, Document } from "@layouthero/core";
import { Button } from "../components/Button.tsx";
import type { CanvasBatch } from "../canvas/types.ts";
import {
  MAX_PAGE_NAME_LENGTH,
  createPageCommand,
  deletePageCommand,
  renamePageCommand,
  reorderPageCommand,
  validatePageName,
} from "../canvas/pageCommand.ts";

export interface PageBarProps {
  document: Document;
  activePageId: string;
  canEdit: boolean;
  onSelectPage: (pageId: string) => void;
  onApply: (batch: CanvasBatch) => CommandResult<ApplyResult>;
  onNotify?: (message: string) => void;
}

export const PageBar: React.FC<PageBarProps> = ({
  document,
  activePageId,
  canEdit,
  onSelectPage,
  onApply,
  onNotify,
}) => {
  const pages = document.manifest.pages;
  const activeIndex = pages.findIndex((page) => page.id.value === activePageId);
  const activePage = activeIndex >= 0 ? pages[activeIndex]! : null;
  const [renaming, setRenaming] = React.useState(false);
  const [draftName, setDraftName] = React.useState(activePage?.name ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const inputId = React.useId();
  const errorId = React.useId();

  React.useEffect(() => {
    setRenaming(false);
    setDraftName(activePage?.name ?? "");
    setError(null);
  }, [activePageId, activePage?.name]);

  React.useEffect(() => {
    if (!renaming) return;
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [renaming]);

  const reportError = (message: string) => {
    setError(message);
    onNotify?.(message);
  };

  const handleCreate = () => {
    if (!canEdit) return;
    setError(null);
    setNotice(null);
    const built = createPageCommand({ document });
    if (!built.ok) {
      reportError(built.message);
      return;
    }
    const result = onApply(built.batch);
    if (!result.ok) {
      reportError(result.error.message);
      return;
    }
    onSelectPage(built.pageId);
  };

  const handleReorder = (delta: -1 | 1) => {
    if (!canEdit || !activePage || activeIndex < 0) return;
    const nextIndex = activeIndex + delta;
    if (nextIndex < 0 || nextIndex >= pages.length) return;
    setError(null);
    setNotice(null);
    const built = reorderPageCommand({
      document,
      pageId: activePage.id.value,
      newIndex: nextIndex,
    });
    if (!built.ok) {
      reportError(built.message);
      return;
    }
    if (built.batch.operations.length === 0) return;
    const result = onApply(built.batch);
    if (!result.ok) {
      reportError(result.error.message);
      return;
    }
    onSelectPage(activePage.id.value);
    const msg = `Przeniesiono stronę ${activePage.name} na pozycję ${nextIndex + 1}.`;
    setNotice(msg);
    onNotify?.(msg);
  };

  const handleDelete = () => {
    if (!canEdit || !activePage) return;
    setError(null);
    setNotice(null);
    const built = deletePageCommand({ document, pageId: activePage.id.value });
    if (!built.ok) {
      reportError(built.message);
      return;
    }
    const result = onApply(built.batch);
    if (!result.ok) {
      reportError(result.error.message);
      return;
    }
    onSelectPage(built.nextActivePageId);
    const msg = built.replacedWithSafeEmptyPage
      ? "Usunięto ostatnią stronę i utworzono bezpieczną pustą stronę (Page 1)."
      : `Usunięto stronę ${activePage.name}.`;
    setNotice(msg);
    onNotify?.(msg);
  };

  const startRename = () => {
    if (!canEdit || !activePage) return;
    setDraftName(activePage.name);
    setError(null);
    setRenaming(true);
  };

  const cancelRename = () => {
    setRenaming(false);
    setDraftName(activePage?.name ?? "");
    setError(null);
  };

  const submitRename = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canEdit || !activePage) return;
    const validated = validatePageName(draftName);
    if (!validated.ok) {
      reportError(validated.message);
      return;
    }
    if (validated.name === activePage.name) {
      cancelRename();
      return;
    }
    const built = renamePageCommand({
      document,
      pageId: activePage.id.value,
      name: validated.name,
    });
    if (!built.ok) {
      reportError(built.message);
      return;
    }
    const result = onApply(built.batch);
    if (!result.ok) {
      reportError(result.error.message);
      return;
    }
    setRenaming(false);
    setError(null);
  };

  return (
    <section className="lh-page-bar" aria-label="Strony projektu">
      <span className="lh-page-bar-label">Strony</span>
      <div
        className="lh-page-tabs"
        role="group"
        aria-label="Przełączanie stron"
        onKeyDown={(event) => {
          if (event.altKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
            event.preventDefault();
            handleReorder(event.key === "ArrowLeft" ? -1 : 1);
          }
        }}
      >
        {pages.map((page) => {
          const active = page.id.value === activePageId;
          return (
            <Button
              key={page.id.value}
              type="button"
              variant="ghost"
              size="compact"
              className={`lh-page-tab ${active ? "lh-page-tab--active" : ""}`}
              aria-current={active ? "page" : undefined}
              aria-label={`Strona ${page.name}`}
              title={page.name}
              onClick={() => onSelectPage(page.id.value)}
            >
              {page.name}
            </Button>
          );
        })}
      </div>
      {renaming && activePage ? (
        <form
          className="lh-page-rename"
          onSubmit={submitRename}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              cancelRename();
            }
          }}
        >
          <label className="lh-sr-only" htmlFor={inputId}>
            Nazwa strony
          </label>
          <input
            ref={inputRef}
            id={inputId}
            value={draftName}
            maxLength={MAX_PAGE_NAME_LENGTH}
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => {
              setDraftName(event.target.value);
              if (error) setError(null);
            }}
          />
          <Button type="submit" variant="primary" size="compact" disabled={!canEdit}>
            Zapisz nazwę
          </Button>
          <Button type="button" variant="ghost" size="compact" onClick={cancelRename}>
            Anuluj
          </Button>
        </form>
      ) : (
        <Button
          type="button"
          variant="ghost"
          size="compact"
          disabled={!canEdit || !activePage}
          onClick={startRename}
        >
          Zmień nazwę
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="compact"
        disabled={!canEdit || !activePage || activeIndex <= 0}
        aria-label="Przesuń stronę w lewo"
        aria-keyshortcuts="Alt+ArrowLeft"
        title="Przesuń stronę w lewo (Alt+Strzałka w lewo)"
        onClick={() => handleReorder(-1)}
      >
        ← Strona
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="compact"
        disabled={!canEdit || !activePage || activeIndex < 0 || activeIndex >= pages.length - 1}
        aria-label="Przesuń stronę w prawo"
        aria-keyshortcuts="Alt+ArrowRight"
        title="Przesuń stronę w prawo (Alt+Strzałka w prawo)"
        onClick={() => handleReorder(1)}
      >
        Strona →
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="compact"
        disabled={!canEdit || !activePage}
        aria-label="Usuń stronę"
        title={
          pages.length <= 1
            ? "Usuń ostatnią stronę (utworzy bezpieczną pustą stronę)"
            : "Usuń aktywną stronę"
        }
        onClick={handleDelete}
      >
        Usuń stronę
      </Button>
      <Button
        type="button"
        variant="primary"
        size="compact"
        disabled={!canEdit}
        onClick={handleCreate}
      >
        Nowa strona
      </Button>
      {error ? (
        <p id={errorId} className="lh-page-error" role="alert">
          {error}
        </p>
      ) : notice ? (
        <p className="lh-page-notice" role="status">
          {notice}
        </p>
      ) : null}
    </section>
  );
};
