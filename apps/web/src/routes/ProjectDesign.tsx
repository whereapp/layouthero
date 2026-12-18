import * as React from "react";
import { useParams } from "react-router-dom";
import { previewCanvasCommand } from "../canvas/connectCanvas";
import { LocalProjectContext, type LocalProject } from "../components/LocalProjectContext";
import { Button } from "../components/Button";
import { storageStatusText } from "../editor/messages";
import { useEditorSession } from "../editor/useEditorSession";
import { Design, type DesignAssetPersistence } from "./Design";

export function ProjectDesign() {
  const project = React.useContext(LocalProjectContext);
  return project ? <ProjectCanvas key={project.opened.projectId} project={project} /> : null;
}

function ProjectCanvas({ project }: { project: LocalProject }) {
  const { pageId: routePage } = useParams();
  const { commands, session } = project;
  const [document, setDocument] = React.useState(() => commands.getDocument());
  const editor = useEditorSession(commands, session, setDocument);
  const storageState = editor.storage;
  const [recoveryError, setRecoveryError] = React.useState(false);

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

  return (
    <>
      <div className="lh-project-save">
        <span role={status.alert || failed ? "alert" : "status"}>{status.text}</span>
        <Button size="compact" variant="ghost" disabled={!dirty || saving} onClick={() => editor.save()}>
          Zapisz
        </Button>
        {failed && dirty && (
          <Button size="compact" variant="ghost" onClick={async () => {
            setRecoveryError(!await downloadRecovery(session, project.opened.projectId));
          }}>
            Pobierz kopię odzyskiwania
          </Button>
        )}
      </div>
      {recoveryError && <p role="alert">Nie udało się przygotować kopii odzyskiwania.</p>}
      <Design
        key={page.id.value}
        document={document}
        pageId={page.id.value}
        onPreview={(batch) => previewCanvasCommand(commands, batch)}
        onCommand={editor.apply}
        editor={editor}
        assetPersistence={assetPersistence}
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

async function downloadRecovery(session: LocalProject["session"], projectId: string): Promise<boolean> {
  const result = await session.exportRecovery();
  if (!result.ok) return false;
  const url = URL.createObjectURL(new Blob([result.value.json], { type: "application/json" }));
  const link = window.document.createElement("a");
  link.href = url;
  link.download = `layouthero-recovery-${encodeURIComponent(projectId)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return true;
}
