import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { previewCanvasCommand } from "../canvas/connectCanvas";
import { LocalProjectContext, type LocalProject } from "../components/LocalProjectContext";
import { Button } from "../components/Button";
import { storageStatusText } from "../editor/messages";
import { useEditorSession } from "../editor/useEditorSession";
import type { ConflictNodeDifference } from "../storage/index.ts";
import {
  readStorageEstimate,
  storageEstimateText,
  type StorageEstimateSnapshot,
} from "../storage/storageEstimate.ts";
import { Design, type DesignAssetPersistence } from "./Design";

export function ProjectDesign() {
  const project = React.useContext(LocalProjectContext);
  return project ? <ProjectCanvas key={project.opened.projectId} project={project} /> : null;
}

function ProjectCanvas({ project }: { project: LocalProject }) {
  const { pageId: routePage } = useParams();
  const navigate = useNavigate();
  const { commands, session } = project;
  const [document, setDocument] = React.useState(() => commands.getDocument());
  const editor = useEditorSession(commands, session, setDocument);
  const storageState = editor.storage;
  const durableRevision = storageState?.revision ?? null;
  const [recoveryError, setRecoveryError] = React.useState(false);
  const [storageEstimate, setStorageEstimate] = React.useState<StorageEstimateSnapshot>({
    status: "loading",
  });

  React.useEffect(() => {
    let cancelled = false;
    setStorageEstimate({ status: "loading" });
    void readStorageEstimate().then((snapshot) => {
      if (!cancelled) setStorageEstimate(snapshot);
    });
    return () => {
      cancelled = true;
    };
  }, [durableRevision]);

  const assetPersistence = React.useMemo<DesignAssetPersistence>(() => ({
    load: () => session.listAssets(),
    save: (draft) => session.putAsset(draft),
    remove: (sha256) => session.deleteAsset(sha256),
  }), [session]);

  const page = routePage === "overview"
    ? document.manifest.pages[0]
    : document.manifest.pages.find((entry) => entry.id.value === routePage);

  if (!page) return <p role="alert">Nie znaleziono strony projektu.</p>;

  const dirty = storageState?.dirty === true;
  const saving = storageState?.status === "saving";
  const failed = storageState?.status === "error" || storageState?.status === "conflict";
  const status = storageStatusText(storageState);
  const storageEstimateLabel = storageEstimateText(storageEstimate);
  const comparison =
    storageState?.status === "conflict" ? storageState.conflictComparison : null;

  return (
    <>
      <div className="lh-project-save">
        <span role={status.alert || failed ? "alert" : "status"}>{status.text}</span>
        <Button size="compact" variant="ghost" disabled={!dirty || saving} onClick={() => editor.save()}>
          Zapisz
        </Button>
        {storageState?.status === "error" && dirty && (
          <Button size="compact" variant="primary" disabled={saving} onClick={() => editor.save()}>
            Ponów zapis
          </Button>
        )}
        {failed && dirty && (
          <Button size="compact" variant="ghost" onClick={async () => {
            setRecoveryError(!await downloadRecovery(session, project.opened.projectId));
          }}>
            Pobierz kopię odzyskiwania
          </Button>
        )}
        <span className="lh-storage-facts">
          <span>Ostatnia trwała rewizja: {durableRevision ?? "brak"}</span>
          <span>{storageEstimateLabel}</span>
        </span>
      </div>
      {storageState?.status === "conflict" && (
        <section className="lh-conflict-compare" aria-label="Porównanie z wersją aktywną">
          {comparison ? (
            <>
              <p>
                Aktywna wersja: rewizja zapisu {comparison.durable.storageRevision}, rewizja dokumentu{" "}
                {comparison.durable.documentRevision}. Twoja kopia: baza{" "}
                {comparison.local.baseStorageRevision ?? "brak"}, rewizja dokumentu{" "}
                {comparison.local.documentRevision}.
              </p>
              <p>Tylko w aktywnej wersji: {formatConflictNodes(comparison.durableOnlyNodes)}</p>
              <p>Tylko w Twojej kopii: {formatConflictNodes(comparison.localOnlyNodes)}</p>
              {comparison.changedNodes.length > 0 && (
                <p>Zmienione w obu: {formatConflictNodes(comparison.changedNodes)}</p>
              )}
              {comparison.titleChanged && (
                <p>
                  Tytuł: aktywna wersja „{comparison.durable.title}”, Twoja kopia „
                  {comparison.local.title}”.
                </p>
              )}
            </>
          ) : (
            <p role="status">Porównuję z aktywną wersją…</p>
          )}
        </section>
      )}
      {recoveryError && (
        <p role="alert">
          Nie udało się pobrać kopii odzyskiwania. Niezapisane zmiany pozostają w edytorze.
        </p>
      )}
      <Design
        key={page.id.value}
        document={document}
        pageId={page.id.value}
        onPreview={(batch) => previewCanvasCommand(commands, batch)}
        onCommand={editor.apply}
        editor={editor}
        assetPersistence={assetPersistence}
        onOpenCopyProject={(projectId, pageId) => navigate(`/p/${projectId}/design/${pageId}`)}
        onImportLhproj={async (importedDocument, importedAssets) => {
          setDocument(importedDocument);
          for (const asset of importedAssets) {
            const saved = await session.putAsset({
              bytes: asset.bytes,
              sha256: asset.sha256,
              mimeType: asset.mimeType,
              width: asset.width ?? null,
              height: asset.height ?? null,
              license: asset.license,
              source: asset.source,
            });
            if (!saved.ok) {
              editor.notify?.(`Failed to store asset ${asset.sha256.slice(0, 8)}`);
            }
          }
        }}
      />
    </>
  );
}

function formatConflictNodes(nodes: readonly ConflictNodeDifference[]): string {
  return nodes.length > 0 ? nodes.map((node) => node.name).join(", ") : "brak";
}

async function downloadRecovery(session: LocalProject["session"], projectId: string): Promise<boolean> {
  let url: string | null = null;
  try {
    const result = await session.exportRecovery();
    if (!result.ok) return false;
    url = URL.createObjectURL(new Blob([result.value.json], { type: "application/json" }));
    const link = window.document.createElement("a");
    link.href = url;
    link.download = `layouthero-recovery-${encodeURIComponent(projectId)}.json`;
    link.click();
    return true;
  } catch {
    return false;
  } finally {
    if (url !== null) {
      const objectUrl = url;
      setTimeout(() => {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // The download already started or failed; revoking is best-effort cleanup.
        }
      }, 0);
    }
  }
}
