import { OnboardingHints } from "../components/OnboardingHints";
import { modifierLabel } from "../editor/commands";
import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "../components/Button";
import { Drawer } from "../components/Drawer";
import { useProjects } from "../hooks/useProjects";
import { formatDateShort } from "./projects/formatDateShort";
import { ProjectThumbnail } from "../projects/ProjectThumbnail";
import { filterAndSortProjects, PROJECT_SORT_OPTIONS, type ProjectSortMode } from "../projects/projectList";
import { projectThumbnailKey, useProjectThumbnails } from "../projects/useProjectThumbnails";
import {
  createCheckpointRepository,
  type IndexedDbCheckpointRepository,
  type TrashedProjectSummary,
} from "../storage/index.ts";
import type { RustRenderer } from "@layouthero/renderer";
import { effectiveArtworkTheme, type ArtworkTheme } from "@layouthero/core";
import { StarterTemplatePicker, type StarterSelection } from "../components/StarterTemplatePicker";
import { getStarterKit, instantiateStarterKit, starterKitAssetDrafts } from "../kits/starterKits";
import { useStorageCapabilityState } from "../components/StorageCompatibilityBanner.tsx";
import { editingGate } from "../storage/storageCapabilityStore.ts";
import { isTemporaryModeEnabled } from "../storage/temporaryMode.ts";

export const Projects: React.FC<{
  repository?: IndexedDbCheckpointRepository;
  loadRenderer?: (signal?: AbortSignal) => Promise<RustRenderer>;
}> = ({ repository, loadRenderer }) => {
  const thumbnailRepository = React.useMemo(
    () => repository ?? createCheckpointRepository(),
    [repository],
  );
  const {
    summaries,
    trash,
    loading,
    status,
    error,
    openProject,
    renameProject,
    updateProjectSettings,
    duplicateProject,
    moveProjectToTrash,
    restoreFromTrash,
    deleteTrashedProject,
    restoreCopy,
    importArchive,
    preservedOriginal,
    clearPreservedOriginal,
    exportRecoveryJson,
  } = useProjects({ repository: thumbnailRepository });

  const [renameOpen, setRenameOpen] = React.useState<string | null>(null);
  const [renameTitle, setRenameTitle] = React.useState("");
  const [renamePendingId, setRenamePendingId] = React.useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = React.useState<{
    projectId: string;
    expectedRevision: number;
    originalTitle: string;
    originalTheme: ArtworkTheme;
  } | null>(null);
  const [settingsTitle, setSettingsTitle] = React.useState("");
  const [settingsTheme, setSettingsTheme] = React.useState<ArtworkTheme>("light");
  const [settingsPending, setSettingsPending] = React.useState(false);
  const closeSettings = React.useCallback(() => {
    setSettingsOpen(null);
  }, []);
  const [duplicateOpen, setDuplicateOpen] = React.useState<string | null>(null);
  const [duplicateTitle, setDuplicateTitle] = React.useState("");
  const [duplicatePendingId, setDuplicatePendingId] = React.useState<string | null>(null);
  const [deleteOpen, setDeleteOpen] = React.useState<string | null>(null);
  const [trashDeleteOpen, setTrashDeleteOpen] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const recoveryInput = React.useRef<HTMLInputElement>(null);
  const archiveInput = React.useRef<HTMLInputElement>(null);
  const [exporting, setExporting] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [sortMode, setSortMode] = React.useState<ProjectSortMode>("updated-desc");

  const displayedProjects = React.useMemo(
    () => filterAndSortProjects(summaries, searchQuery, sortMode),
    [searchQuery, sortMode, summaries],
  );
  const thumbnails = useProjectThumbnails({
    repository: thumbnailRepository,
    summaries: displayedProjects,
    loadRenderer,
  });
  const trimmedQuery = searchQuery.trim();
  const storageGate = editingGate(useStorageCapabilityState());
  const temporaryMode = isTemporaryModeEnabled();

  const summaryFor = (projectId: string) => summaries.find((s) => s.projectId === projectId);
  const trashFor = (projectId: string) => trash.find((item) => item.projectId === projectId);

  const handleRenameSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const projectId = renameOpen;
    if (!projectId) return;
    const summary = summaryFor(projectId);
    if (!summary) return;
    setRenamePendingId(projectId);
    setNotice(null);
    const ok = await renameProject(projectId, summary.revision, renameTitle);
    if (ok) {
      setRenameOpen(null);
      setRenameTitle("");
    }
    setRenamePendingId(null);
  };

  const handleOpenSettings = async (projectId: string) => {
    setNotice(null);
    const loaded = await openProject(projectId);
    if (!loaded) return;
    const theme = effectiveArtworkTheme(loaded.document);
    setSettingsOpen({
      projectId,
      expectedRevision: loaded.revision,
      originalTitle: loaded.title,
      originalTheme: theme,
    });
    setSettingsTitle(loaded.title);
    setSettingsTheme(theme);
  };

  const handleSettingsSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const draft = settingsOpen;
    if (!draft) return;
    const title = settingsTitle.trim();
    if (!title) return;
    setSettingsPending(true);
    setNotice(null);
    const result = await updateProjectSettings(draft.projectId, draft.expectedRevision, {
      ...(title !== draft.originalTitle ? { title } : {}),
      ...(settingsTheme !== draft.originalTheme ? { artworkTheme: settingsTheme } : {}),
    });
    setSettingsPending(false);
    if (result) {
      setSettingsOpen(null);
      setNotice(
        `Zapisano ustawienia projektu „${result.title}”. Motyw grafiki projektu jest osobny od motywu i gęstości interfejsu.`,
      );
    }
  };

  const handleDuplicateSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const projectId = duplicateOpen;
    if (!projectId) return;
    const summary = summaryFor(projectId);
    if (!summary) return;
    setDuplicatePendingId(projectId);
    setNotice(null);
    const result = await duplicateProject(projectId, summary.revision, duplicateTitle);
    setDuplicatePendingId(null);
    if (result) {
      setDuplicateOpen(null);
      setDuplicateTitle("");
      setNotice(
        result.titleAdjusted
          ? `Utworzono kopię „${result.project.title}”. Nazwa była zajęta, więc dodano unikalny numer.`
          : `Utworzono kopię „${result.project.title}”. Oryginał pozostał bez zmian.`,
      );
    }
  };

  const handleDeleteConfirm = async () => {
    const projectId = deleteOpen;
    if (!projectId) return;
    const summary = summaryFor(projectId);
    if (!summary) return;
    setDeleteOpen(null);
    setNotice(null);
    const ok = await moveProjectToTrash(projectId, summary.revision);
    if (!ok) {
      setDeleteOpen(projectId);
    } else {
      setNotice(`Projekt „${summary.title}” przeniesiono do kosza. Możesz go przywrócić.`);
    }
  };

  const handleRestoreFromTrash = async (item: TrashedProjectSummary) => {
    setNotice(null);
    const result = await restoreFromTrash(item.projectId, item.trashRevision);
    if (!result) return;
    setNotice(
      result.titleAdjusted
        ? `Przywrócono projekt jako „${result.project.title}”. Nazwa „${result.originalTitle}” była zajęta, więc istniejące projekty pozostały bez zmian.`
        : `Przywrócono projekt „${result.project.title}”.`,
    );
  };

  const handleTrashDeleteConfirm = async () => {
    const projectId = trashDeleteOpen;
    if (!projectId) return;
    const item = trashFor(projectId);
    if (!item) return;
    setTrashDeleteOpen(null);
    setNotice(null);
    const ok = await deleteTrashedProject(projectId, item.trashRevision);
    if (!ok) {
      setTrashDeleteOpen(projectId);
    } else {
      setNotice(`Bezpowrotnie usunięto projekt „${item.title}” z kosza.`);
    }
  };

  const handleImportArchive = async (file: File) => {
    setNotice(null);
    const imported = await importArchive(file);
    if (imported) {
      setNotice(`Zaimportowano projekt „${imported.title}” z archiwum .lhproj.`);
    }
  };

  const handleKeepOriginalArchive = () => {
    if (!preservedOriginal) return;
    const buffer = new ArrayBuffer(preservedOriginal.bytes.byteLength);
    new Uint8Array(buffer).set(preservedOriginal.bytes);
    const blob = new Blob([buffer], {
      type: "application/octet-stream",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = preservedOriginal.fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
    clearPreservedOriginal();
  };

  const handleExport = async (projectId: string) => {
    setExporting(projectId);
    const json = await exportRecoveryJson(projectId);
    setExporting(null);
    if (!json) return;
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const fileName = `layouthero-recovery-${projectId}.json`;
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="lh-route lh-projects">
      <div className="lh-projects-hero">
        <h1>Projekty</h1>
        <p>
          {temporaryMode
            ? "Tryb tymczasowy: projekty są tylko w pamięci tej karty i znikną po jej zamknięciu. Pobierz kopię, jeśli chcesz je zachować."
            : "Twoje lokalne projekty są przechowywane w przeglądarce (IndexedDB). Nie wymagają konta ani połączenia z AI."}
        </p>
        <div className="lh-projects-actions">
          {storageGate === "ready" ? (
            <Link
              className="lh-button lh-button--primary lh-button--comfortable"
              to="/projects/new"
            >
              Utwórz projekt
            </Link>
          ) : (
            <button
              type="button"
              className="lh-button lh-button--primary lh-button--comfortable"
              disabled
              data-testid="create-project-locked"
            >
              Utwórz projekt
            </button>
          )}
          <button type="button" className="lh-button lh-button--ghost lh-button--comfortable"
            disabled={status === "saving"} onClick={() => recoveryInput.current?.click()}>
            Odtwórz kopię jako nowy projekt
          </button>
          <input ref={recoveryInput} hidden aria-label="Plik kopii odzyskiwania" type="file" accept=".json,application/json" disabled={status === "saving"}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                event.currentTarget.value = "";
                if (file) void restoreCopy(file);
              }}
            />
          <button type="button" className="lh-button lh-button--ghost lh-button--comfortable"
            disabled={status === "saving"} onClick={() => archiveInput.current?.click()}>
            Importuj .lhproj
          </button>
          <input ref={archiveInput} hidden aria-label="Plik archiwum .lhproj" type="file" accept=".lhproj" disabled={status === "saving"}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (file) void handleImportArchive(file);
            }}
          />
        </div>
      </div>

      {error && (
        <div className="lh-projects-banner lh-banner--error" role="alert">
          <span>{error}</span>
          {preservedOriginal && (
            <button
              type="button"
              className="lh-button lh-button--ghost lh-button--compact"
              onClick={handleKeepOriginalArchive}
            >
              Zachowaj oryginalny plik ({preservedOriginal.fileName})
            </button>
          )}
        </div>
      )}
      {notice && (
        <div
          className="lh-projects-banner lh-banner--notice"
          role="status"
          data-testid="projects-notice"
        >
          {notice}
        </div>
      )}

      <h2 className="lh-section-title">Ostatnie projekty</h2>

      {loading ? (
        <div className="lh-empty-state"><p>Wczytywanie projektów…</p></div>
      ) : summaries.length === 0 ? (
        <div className="lh-empty-state">
          <p>Nie masz jeszcze lokalnych projektów.</p>
          <p className="lh-empty-hint">
            Utwórz pierwszy pusty projekt — działa bez konta i bez AI.
          </p>
        </div>
      ) : (
        <>
          <div className="lh-projects-toolbar" role="search" aria-label="Wyszukiwanie i sortowanie projektów">
            <div className="lh-field lh-projects-search">
              <label htmlFor="projects-search">Szukaj projektów</label>
              <div className="lh-projects-search-row">
                <input
                  id="projects-search"
                  type="search"
                  data-testid="projects-search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && searchQuery.length > 0) {
                      event.preventDefault();
                      setSearchQuery("");
                    }
                  }}
                  placeholder="Nazwa projektu"
                  autoComplete="off"
                />
                {searchQuery.length > 0 ? (
                  <button
                    type="button"
                    className="lh-button lh-button--ghost lh-button--compact"
                    data-testid="projects-search-clear"
                    onClick={() => setSearchQuery("")}
                  >
                    Wyczyść
                  </button>
                ) : null}
              </div>
            </div>
            <div className="lh-field lh-projects-sort">
              <label htmlFor="projects-sort">Sortowanie projektów</label>
              <select
                id="projects-sort"
                data-testid="projects-sort"
                value={sortMode}
                onChange={(event) => setSortMode(event.target.value as ProjectSortMode)}
              >
                {PROJECT_SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="lh-projects-count" role="status" aria-live="polite" data-testid="projects-result-count">
            {trimmedQuery.length > 0
              ? `Wyświetlane projekty: ${displayedProjects.length} z ${summaries.length} dla „${trimmedQuery}”.`
              : `Liczba projektów: ${summaries.length}.`}
          </p>

          {displayedProjects.length === 0 ? (
            <div className="lh-empty-state" data-testid="projects-no-results">
              <p>Brak projektów pasujących do wyszukiwania „{trimmedQuery}”.</p>
              <p className="lh-empty-hint">Zmień frazę lub wyczyść wyszukiwanie, aby zobaczyć wszystkie projekty.</p>
              <button
                type="button"
                className="lh-button lh-button--ghost lh-button--comfortable"
                onClick={() => setSearchQuery("")}
              >
                Wyczyść wyszukiwanie
              </button>
            </div>
          ) : (
            <div className="lh-projects-list">
              {displayedProjects.map((summary) => {
                const thumbnailKey = projectThumbnailKey(summary);
                return (
                  <article
                    key={summary.projectId}
                    className="lh-project-card"
                    data-testid="project-card"
                    data-project-id={summary.projectId}
                    data-document-id={summary.documentId}
                    data-storage-revision={summary.revision}
                    data-document-revision={summary.documentRevision}
                    data-thumbnail-key={thumbnailKey}
                  >
                    <ProjectThumbnail summary={summary} state={thumbnails[thumbnailKey]} />
                <div className="lh-project-info">
                  <h3 data-testid="project-title">{summary.title}</h3>
                  <p className="lh-project-meta">
                    Zmienione {formatDateShort(summary.updatedAt)} &middot;
                    rewizja dokumentu {summary.documentRevision}
                  </p>
                </div>
                <div className="lh-project-actions">
                  <Link
                    data-testid="open-project-link"
                    className="lh-button lh-button--ghost lh-button--comfortable"
                    to={`/p/${encodeURIComponent(summary.projectId)}/plan`}
                  >
                    Otwórz projekt
                  </Link>
                  <button
                    data-testid="duplicate-project-button"
                    className="lh-button lh-button--ghost lh-button--comfortable"
                    onClick={() => {
                      setDuplicateOpen(summary.projectId);
                      setDuplicateTitle(`${summary.title} (kopia)`.slice(0, 128));
                    }}
                    disabled={status === "saving"}
                  >
                    Duplikuj projekt
                  </button>
                  <button
                    data-testid="project-settings-button"
                    className="lh-button lh-button--ghost lh-button--comfortable"
                    onClick={() => void handleOpenSettings(summary.projectId)}
                    disabled={status === "saving"}
                  >
                    Ustawienia projektu
                  </button>
                  <button
                    data-testid="rename-project-button"
                    className="lh-button lh-button--ghost lh-button--comfortable"
                    onClick={() => {
                      setRenameOpen(summary.projectId);
                      setRenameTitle(summary.title);
                    }}
                    disabled={status === "saving"}
                  >
                    Zmień nazwę
                  </button>
                  <button
                    data-testid="export-recovery-button"
                    className="lh-button lh-button--ghost lh-button--comfortable"
                    onClick={() => void handleExport(summary.projectId)}
                    disabled={status === "saving" || exporting === summary.projectId}
                  >
                    {exporting === summary.projectId ? "Eksportowanie…" : "Eksport odzyskiwania"}
                  </button>
                  <button
                    data-testid="delete-project-button"
                    className="lh-button lh-button--danger lh-button--comfortable"
                    onClick={() => setDeleteOpen(summary.projectId)}
                    disabled={status === "saving"}
                  >
                    Usuń projekt
                  </button>
                </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {!loading && (
        <section
          className="lh-projects-trash"
          aria-labelledby="projects-trash-heading"
          data-testid="projects-trash"
        >
          <div className="lh-projects-trash-head">
            <h2 id="projects-trash-heading" className="lh-section-title">
              Kosz projektów
            </h2>
            <p className="lh-projects-trash-hint">
              Przeniesione projekty zostają tutaj, dopóki nie usuniesz ich bezpowrotnie.
            </p>
          </div>
          {trash.length === 0 ? (
            <p className="lh-empty-hint" data-testid="projects-trash-empty">
              Kosz jest pusty.
            </p>
          ) : (
            <div className="lh-projects-trash-list">
              {trash.map((item) => (
                <article
                  key={item.projectId}
                  className="lh-trash-item"
                  data-testid="trash-item"
                  data-project-id={item.projectId}
                  data-storage-revision={item.storageRevision}
                  data-trash-revision={item.trashRevision}
                >
                  <div className="lh-trash-info">
                    <h3 data-testid="trash-title">{item.title}</h3>
                    <p className="lh-project-meta">
                      Usunięty {formatDateShort(item.deletedAt)} &middot; rewizja
                      dokumentu {item.documentRevision}
                    </p>
                  </div>
                  <div className="lh-project-actions">
                    <button
                      type="button"
                      data-testid="restore-trash-button"
                      className="lh-button lh-button--primary lh-button--comfortable"
                      onClick={() => void handleRestoreFromTrash(item)}
                      disabled={status === "saving"}
                    >
                      Przywróć
                    </button>
                    <button
                      type="button"
                      data-testid="delete-trash-button"
                      className="lh-button lh-button--danger lh-button--comfortable"
                      onClick={() => setTrashDeleteOpen(item.projectId)}
                      disabled={status === "saving"}
                    >
                      Usuń bezpowrotnie
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <OnboardingHints modifierLabel={modifierLabel()} onDismiss={() => {}} />

      <Drawer
        isOpen={deleteOpen !== null}
        onClose={() => setDeleteOpen(null)}
        title="Usuń projekt"
      >
        {deleteOpen !== null && (
          <>
            <p>
              Czy chcesz przenieść projekt{" "}
              <strong>{summaryFor(deleteOpen)?.title ?? ""}</strong> do kosza?
              Projekt zniknie z listy, ale możesz go później przywrócić.
            </p>
            <div className="lh-form-actions">
              <button
                data-testid="delete-cancel"
                className="lh-button lh-button--ghost lh-button--comfortable"
                onClick={() => setDeleteOpen(null)}
                disabled={status === "saving"}
              >
                Anuluj
              </button>
              <button
                data-testid="delete-confirm"
                className="lh-button lh-button--danger lh-button--comfortable"
                onClick={handleDeleteConfirm}
                disabled={status === "saving"}
              >
                {status === "saving" ? "Przenoszenie…" : "Przenieś do kosza"}
              </button>
            </div>
          </>
        )}
      </Drawer>

      <Drawer
        isOpen={trashDeleteOpen !== null}
        onClose={() => setTrashDeleteOpen(null)}
        title="Usuń bezpowrotnie z kosza"
      >
        {trashDeleteOpen !== null && (
          <>
            <p>
              Czy na pewno chcesz bezpowrotnie usunąć projekt{" "}
              <strong>{trashFor(trashDeleteOpen)?.title ?? ""}</strong>? Tej
              operacji nie da się cofnąć.
            </p>
            <div className="lh-form-actions">
              <button
                data-testid="trash-delete-cancel"
                className="lh-button lh-button--ghost lh-button--comfortable"
                onClick={() => setTrashDeleteOpen(null)}
                disabled={status === "saving"}
              >
                Anuluj
              </button>
              <button
                data-testid="trash-delete-confirm"
                className="lh-button lh-button--danger lh-button--comfortable"
                onClick={handleTrashDeleteConfirm}
                disabled={status === "saving"}
              >
                {status === "saving" ? "Usuwanie…" : "Usuń bezpowrotnie"}
              </button>
            </div>
          </>
        )}
      </Drawer>

      <Drawer
        isOpen={duplicateOpen !== null}
        onClose={() => {
          setDuplicateOpen(null);
          setDuplicateTitle("");
        }}
        title="Duplikuj projekt"
      >
        {duplicateOpen !== null && (
          <form onSubmit={handleDuplicateSubmit} className="lh-dialog-form">
            <label htmlFor="duplicate-dialog-input">Nazwa kopii</label>
            <input
              id="duplicate-dialog-input"
              data-testid="duplicate-dialog-input"
              value={duplicateTitle}
              onChange={(event) => setDuplicateTitle(event.target.value)}
              autoFocus
              required
              maxLength={128}
            />
            <p className="lh-project-meta">
              Kopia otrzyma nowe identyfikatory projektu i dokumentu. Oryginał
              pozostanie bez zmian.
            </p>
            <div className="lh-form-actions">
              <button
                type="button"
                data-testid="duplicate-dialog-cancel"
                className="lh-button lh-button--ghost lh-button--comfortable"
                onClick={() => {
                  setDuplicateOpen(null);
                  setDuplicateTitle("");
                }}
                disabled={status === "saving" && duplicatePendingId === duplicateOpen}
              >
                Anuluj
              </button>
              <button
                data-testid="duplicate-dialog-save"
                className="lh-button lh-button--primary lh-button--comfortable"
                type="submit"
                disabled={!duplicateTitle.trim() || status === "saving" || duplicatePendingId !== null}
              >
                {duplicatePendingId !== null ? "Duplikowanie…" : "Duplikuj"}
              </button>
            </div>
          </form>
        )}
      </Drawer>

      <Drawer
        isOpen={settingsOpen !== null}
        onClose={closeSettings}
        title="Ustawienia projektu"
      >
        {settingsOpen !== null && (
          <form onSubmit={handleSettingsSubmit} className="lh-dialog-form">
            <div className="lh-field">
              <label htmlFor="project-settings-title">Nazwa projektu</label>
              <input
                id="project-settings-title"
                data-testid="project-settings-title"
                data-autofocus
                value={settingsTitle}
                onChange={(event) => setSettingsTitle(event.target.value)}
                autoFocus
                required
                maxLength={128}
                disabled={settingsPending}
              />
            </div>
            <div className="lh-field">
              <label htmlFor="project-settings-theme">Motyw grafiki</label>
              <select
                id="project-settings-theme"
                data-testid="project-settings-theme"
                value={settingsTheme}
                onChange={(event) => setSettingsTheme(event.target.value as ArtworkTheme)}
                disabled={settingsPending}
              >
                <option value="light">Jasny</option>
                <option value="dark">Ciemny</option>
              </select>
            </div>
            <p className="lh-project-meta">
              Motyw grafiki należy do projektu i zmienia wyłącznie grafikę dokumentu.
              Motyw i gęstość interfejsu ustawiasz osobno w widoku Ustawienia.
            </p>
            <div className="lh-form-actions">
              <button
                type="button"
                data-testid="project-settings-cancel"
                className="lh-button lh-button--ghost lh-button--comfortable"
                onClick={closeSettings}
                disabled={settingsPending}
              >
                Anuluj
              </button>
              <button
                data-testid="project-settings-save"
                className="lh-button lh-button--primary lh-button--comfortable"
                type="submit"
                disabled={
                  !settingsTitle.trim() ||
                  (settingsTitle.trim() === settingsOpen.originalTitle &&
                    settingsTheme === settingsOpen.originalTheme) ||
                  settingsPending ||
                  status === "saving"
                }
              >
                {settingsPending ? "Zapisywanie…" : "Zapisz"}
              </button>
            </div>
          </form>
        )}
      </Drawer>

      <Drawer
        isOpen={renameOpen !== null}
        onClose={() => {
          setRenameOpen(null);
          setRenameTitle("");
        }}
        title="Zmień nazwę projektu"
      >
        {renameOpen !== null && (
          <form onSubmit={handleRenameSubmit} className="lh-rename-form">
            <label htmlFor="rename-dialog-input">Nazwa projektu</label>
            <input
              id="rename-dialog-input"
              data-testid="rename-dialog-input"
              value={renameTitle}
              onChange={(event) => setRenameTitle(event.target.value)}
              autoFocus
              required
              maxLength={128}
            />
            <div className="lh-form-actions">
              <button
                type="button"
                data-testid="rename-dialog-cancel"
                className="lh-button lh-button--ghost lh-button--comfortable"
                onClick={() => {
                  setRenameOpen(null);
                  setRenameTitle("");
                }}
                disabled={status === "saving" && renamePendingId === renameOpen}
              >
                Anuluj
              </button>
              <button
                data-testid="rename-dialog-save"
                className="lh-button lh-button--primary lh-button--comfortable"
                type="submit"
                disabled={!renameTitle.trim() || status === "saving" || renamePendingId !== null}
              >
                {renamePendingId !== null ? "Zapisywanie…" : "Zapisz"}
              </button>
            </div>
          </form>
        )}
      </Drawer>
    </div>
  );
};

export const NewProject: React.FC<{ repository?: IndexedDbCheckpointRepository }> = ({
  repository,
}) => {
  const navigate = useNavigate();
  const { createProject, status, error } = useProjects({ repository });
  const [title, setTitle] = React.useState("");
  const [starter, setStarter] = React.useState<StarterSelection>("blank");
  const createReasonId = React.useId();
  const createDisabledReason = status === "saving"
    ? "Trwa tworzenie projektu…"
    : !title.trim()
      ? "Wpisz nazwę projektu, aby utworzyć projekt."
      : undefined;

  const handleStarterChange = (next: StarterSelection) => {
    setStarter(next);
    if (next !== "blank" && !title.trim()) {
      const kit = getStarterKit(next);
      if (kit) setTitle(kit.name);
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) return;
    const initialDocument = starter === "blank" ? undefined : instantiateStarterKit(starter, trimmed);
    const initialAssets = starter === "blank" ? undefined : starterKitAssetDrafts(starter);
    const id = await createProject(trimmed, initialDocument, initialAssets);
    if (id) {
      navigate(`/p/${encodeURIComponent(id)}/plan`);
    }
  };

  return (
    <div className="lh-route lh-projects">
      <h1>Nowy projekt</h1>
      <p className="lh-subtitle">
        Utwórz pusty projekt lub zacznij od jednego z kuratorowanych zestawów lokalnie. Nie wymaga konta ani AI. AI i połączenia
        z providerami można skonfigurować później w Ustawieniach.
      </p>
      {error && <div className="lh-projects-banner lh-banner--error" role="alert">{error}</div>}
      <form onSubmit={handleSubmit} className="lh-new-project-form">
        <div className="lh-field">
          <label htmlFor="project-name">Nazwa projektu</label>
          <input
            id="project-name"
            required
            maxLength={128}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <p className="lh-hint">Nazwa jest tylko etykietą lokalną; identyfikator projektu jest nadawany automatycznie i nie zależy od nazwy.</p>
        </div>
        <StarterTemplatePicker selected={starter} onSelect={handleStarterChange} />
        <div className="lh-form-actions">
          <Link
            className="lh-button lh-button--ghost lh-button--comfortable"
            to="/projects"
          >
            Anuluj
          </Link>
          <Button
            variant="primary"
            type="submit"
            disabled={!title.trim() || status === "saving"}
            aria-describedby={createDisabledReason ? createReasonId : undefined}
            title={createDisabledReason}
          >
            {status === "saving" ? "Tworzenie…" : "Utwórz projekt"}
          </Button>
        </div>
        {createDisabledReason && (
          <p id={createReasonId} className="lh-hint">
            {createDisabledReason}
          </p>
        )}
      </form>
    </div>
  );
};
