import * as React from "react";
import { Button } from "../components/Button";
import { LocalProjectContext, type LocalProject } from "../components/LocalProjectContext";
import {
  buildExportBundle,
  type ExportBundle,
  type ExportFileEntry,
} from "../export/exportBundle";

export const Deliver: React.FC = () => {
  const project = React.useContext(LocalProjectContext);
  return (
    <div className="lh-route lh-deliver">
      <h1>Deliver</h1>
      <p className="lh-subtitle">Inspect nodes, map components, and export artifacts.</p>
      {project ? <DeliverWorkspace project={project} /> : <DeliverStaticCards />}
    </div>
  );
};

function DeliverStaticCards() {
  return (
    <div className="lh-deliver-grid">
      <article className="lh-deliver-card">
        <h3>Inspect &amp; code</h3>
        <p>Node dimensions, layout, tokens, and code mapping.</p>
        <p className="lh-hint">Otwórz projekt, aby sprawdzić dokument i wygenerować kod.</p>
      </article>
      <article className="lh-deliver-card">
        <h3>Export</h3>
        <p>HTML/CSS, React, or SVG from the exact revision.</p>
        <p className="lh-hint">Pliki HTML, CSS, TSX i .lhproj pojawią się po otwarciu projektu.</p>
      </article>
      <article className="lh-deliver-card">
        <h3>Diagnostics</h3>
        <p>Unsupported fields and conversion loss report.</p>
        <p className="lh-hint">Diagnostyka eksportu jest dostępna w otwartym projekcie.</p>
      </article>
    </div>
  );
}

interface DeliverState {
  status: "idle" | "loading" | "ready" | "error";
  bundle: ExportBundle | null;
  error: string | null;
}

function DeliverWorkspace({ project }: { project: LocalProject }) {
  const [state, setState] = React.useState<DeliverState>({
    status: "idle",
    bundle: null,
    error: null,
  });
  const [downloadError, setDownloadError] = React.useState<string | null>(null);

  const generate = React.useCallback(async () => {
    setState((prev) => ({ ...prev, status: "loading", error: null }));
    setDownloadError(null);
    const document = project.commands.getDocument();
    const result = await buildExportBundle(document, project.session);
    if (result.ok) {
      setState({ status: "ready", bundle: result.value, error: null });
    } else {
      setState((prev) => ({ ...prev, status: "error", error: result.error }));
    }
  }, [project]);

  React.useEffect(() => {
    void generate();
  }, [generate]);

  const downloadFile = (file: ExportFileEntry) => {
    setDownloadError(null);
    let url: string | null = null;
    try {
      let blob: Blob;
      if (file.bytes) {
        const buffer = new ArrayBuffer(file.bytes.byteLength);
        new Uint8Array(buffer).set(file.bytes);
        blob = new Blob([buffer], { type: file.mimeType });
      } else {
        blob = new Blob([file.text ?? ""], { type: file.mimeType });
      }
      url = URL.createObjectURL(blob);
      const link = window.document.createElement("a");
      link.href = url;
      link.download = file.path;
      link.click();
    } catch (cause) {
      setDownloadError(
        `Nie udało się pobrać pliku ${file.path}: ${cause instanceof Error ? cause.message : String(cause)}. Poprzedni zestaw plików pozostał dostępny.`,
      );
    } finally {
      if (url !== null) {
        const objectUrl = url;
        setTimeout(() => {
          try {
            URL.revokeObjectURL(objectUrl);
          } catch {
            // Best-effort cleanup after the download started.
          }
        }, 0);
      }
    }
  };

  const bundle = state.bundle;
  const loading = state.status === "loading";

  return (
    <>
      {state.error && (
        <p
          role="alert"
          data-testid="deliver-error"
          className="lh-inspector-status lh-inspector-status--error"
        >
          {state.error}
          {bundle ? " Poprzedni poprawny zestaw plików pozostał dostępny." : ""}
        </p>
      )}
      {downloadError && (
        <p
          role="alert"
          data-testid="deliver-download-error"
          className="lh-inspector-status lh-inspector-status--error"
        >
          {downloadError}
        </p>
      )}
      {loading && !bundle && (
        <p role="status" data-testid="deliver-loading" className="lh-inspector-status">
          Generuję eksport z bieżącej rewizji…
        </p>
      )}
      {bundle && (
        <p data-testid="deliver-status" className="lh-inspector-hint" role="status">
          {loading
            ? "Generuję nowy eksport; poprzedni zestaw pozostaje widoczny…"
            : `Eksport gotowy: rewizja ${bundle.revision} · plików: ${bundle.files.length}`}
        </p>
      )}
      <div className="lh-deliver-grid">
        <article className="lh-deliver-card" aria-labelledby="deliver-inspect-heading">
          <h3 id="deliver-inspect-heading">Inspect &amp; code</h3>
          <p>Node dimensions, layout, tokens, and code mapping.</p>
          {bundle ? (
            <dl className="lh-capability-list" data-testid="deliver-inspect">
              <div>
                <dt>Dokument</dt>
                <dd>{bundle.documentTitle}</dd>
              </div>
              <div>
                <dt>Rewizja</dt>
                <dd>{bundle.revision}</dd>
              </div>
              <div>
                <dt>Status handoff</dt>
                <dd>{bundle.handoffStatus}</dd>
              </div>
              <div>
                <dt>Zasoby</dt>
                <dd>{bundle.assetCount}</dd>
              </div>
            </dl>
          ) : (
            <p className="lh-hint" data-testid="deliver-inspect-empty">
              {loading ? "Odczytywanie bieżącej rewizji…" : "Brak wygenerowanego eksportu."}
            </p>
          )}
        </article>
        <article className="lh-deliver-card" aria-labelledby="deliver-export-heading">
          <h3 id="deliver-export-heading">Export</h3>
          <p>HTML/CSS, React, or SVG from the exact revision.</p>
          <div className="lh-editor-actions">
            <Button
              variant="primary"
              size="compact"
              disabled={loading}
              aria-busy={loading}
              onClick={() => void generate()}
            >
              Generuj eksport
            </Button>
          </div>
          {bundle ? (
            <ul className="lh-export-files" aria-label="Pliki eksportu" data-testid="export-files">
              {bundle.files.map((file) => (
                <li key={file.path} data-testid={`export-file-${file.kind}`}>
                  <span className="lh-export-path">{file.path}</span>
                  <span className="lh-export-meta">
                    {file.kind.toUpperCase()} · {file.size} B
                  </span>
                  <Button
                    variant="ghost"
                    size="compact"
                    onClick={() => downloadFile(file)}
                  >
                    Pobierz {file.path}
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="lh-hint" data-testid="export-empty">
              {loading ? "Generowanie plików eksportu…" : "Brak plików do pobrania."}
            </p>
          )}
        </article>
        <article className="lh-deliver-card" aria-labelledby="deliver-diagnostics-heading">
          <h3 id="deliver-diagnostics-heading">Diagnostics</h3>
          <p>Unsupported fields and conversion loss report.</p>
          {bundle ? (
            bundle.diagnostics.length === 0 ? (
              <p className="lh-hint" data-testid="diagnostics-empty">
                Brak diagnostyki dla rewizji {bundle.revision}.
              </p>
            ) : (
              <ul className="lh-diagnostics-list" aria-label="Diagnostyka eksportu" data-testid="diagnostics-list">
                {bundle.diagnostics.map((diagnostic, index) => (
                  <li
                    key={`${diagnostic.source}:${diagnostic.ruleId}:${diagnostic.nodeId ?? ""}:${index}`}
                    data-testid="deliver-diagnostic"
                    data-severity={diagnostic.severity}
                    className={`lh-finding-item lh-finding-item--${diagnostic.severity}`}
                  >
                    <span className={`lh-severity lh-severity--${diagnostic.severity}`}>
                      {diagnostic.severity}
                    </span>
                    <code>{diagnostic.ruleId}</code>
                    {diagnostic.nodeId ? ` · ${diagnostic.nodeId}` : ""}
                    <p className="lh-finding-message">{diagnostic.message}</p>
                  </li>
                ))}
              </ul>
            )
          ) : (
            <p className="lh-hint" data-testid="diagnostics-empty">
              {loading ? "Analizowanie diagnostyki…" : "Brak diagnostyki."}
            </p>
          )}
        </article>
      </div>
    </>
  );
}
