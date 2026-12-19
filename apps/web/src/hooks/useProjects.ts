import * as React from "react";
import { MAX_ARCHIVE_BYTES, type ArtworkTheme, type Document } from "@layouthero/core";
import {
  MAX_RECOVERY_BUNDLE_BYTES,
  StorageError,
  createCheckpointRepository,
  type DuplicateProjectResult,
  type IndexedDbCheckpointRepository,
  type LoadedProject,
  type ProjectAssetDraft,
  type ProjectSummary,
  type RestoreProjectResult,
  type TrashedProjectSummary,
  type UpdateProjectSettingsInput,
} from "../storage/index.ts";

export type ProjectsStatus = "idle" | "saving";

export interface ProjectsActions {
  summaries: ProjectSummary[];
  trash: TrashedProjectSummary[];
  loading: boolean;
  status: ProjectsStatus;
  error: string | null;
  createProject: (
    title: string,
    initialDocument?: Document,
    initialAssets?: readonly ProjectAssetDraft[],
  ) => Promise<string | null>;
  openProject: (projectId: string) => Promise<LoadedProject | null>;
  renameProject: (projectId: string, expectedRevision: number, title: string) => Promise<boolean>;
  updateProjectSettings: (
    projectId: string,
    expectedRevision: number,
    settings: Pick<UpdateProjectSettingsInput, "title" | "artworkTheme">,
  ) => Promise<LoadedProject | null>;
  duplicateProject: (
    projectId: string,
    expectedRevision: number,
    title?: string,
  ) => Promise<DuplicateProjectResult | null>;
  deleteProject: (projectId: string, expectedRevision: number) => Promise<boolean>;
  moveProjectToTrash: (projectId: string, expectedRevision: number) => Promise<boolean>;
  restoreFromTrash: (
    projectId: string,
    expectedTrashRevision: number,
  ) => Promise<RestoreProjectResult | null>;
  deleteTrashedProject: (projectId: string, expectedTrashRevision: number) => Promise<boolean>;
  restoreCopy: (file: File) => Promise<void>;
  importArchive: (file: File) => Promise<{ projectId: string; title: string } | null>;
  /** Original file bytes preserved when an import was refused as a newer format (RS09). */
  preservedOriginal: { fileName: string; bytes: Uint8Array; message: string } | null;
  clearPreservedOriginal: () => void;
  exportRecoveryJson: (projectId: string) => Promise<string | null>;
  refresh: () => Promise<void>;
}

function userMessage(error: unknown): string {
  if (error instanceof StorageError) {
    switch (error.code) {
      case "VALIDATION":
        return "Nieprawidłowe dane projektu.";
      case "NOT_FOUND":
        return "Projekt nie został znaleziony.";
      case "REVISION_CONFLICT":
        return "Projekt został zmieniony w innym miejscu. Odśwież listę i spróbuj ponownie.";
      case "TAB_CONFLICT":
        return "Inna karta już edytuje ten projekt. Spróbuj ponownie za chwilę.";
      case "QUOTA_EXCEEDED":
        return "Przekroczono limit magazynu lokalnego. Usuń niepotrzebne projekty lub wyczyść dane witryny.";
      case "INDEXEDDB_UNAVAILABLE":
        return "Baza danych lokalnej nie jest dostępna w tej przeglądarce.";
      case "DB_BLOCKED":
        return "Baza danych jest zablokowana przez inną kartę. Spróbuj ponownie za chwilę.";
      case "CORRUPTED_DATA":
        return "Dane projektu są uszkodzone. Użyj eksportu odzyskiwania.";
      case "TRANSACTION_ABORTED":
        return "Operacja została przerwana. Spróbuj ponownie.";
      case "IO_FAILURE":
        return "Błąd odczytu/zapisu bazy danych lokalnej.";
      case "SECURITY_VIOLATION":
        return "Odrzucano treść: wykryto niedozwolony token.";
      case "UNSUPPORTED_NEWER_FORMAT":
        return "Plik utworzony w nowszej wersji LayoutHero. Zaktualizuj aplikację, aby go otworzyć. Oryginalny plik nie został zmieniony i możesz go zachować.";
      default:
        return error.message || "Wystąpił błąd magazynu lokalnego.";
    }
  }
  return error instanceof Error ? error.message : "Wystąpił nieoczekiwany błąd.";
}

export function useProjects({
  repository,
}: { repository?: IndexedDbCheckpointRepository } = {}): ProjectsActions {
  const repo = React.useMemo<IndexedDbCheckpointRepository>(
    () => repository ?? createCheckpointRepository(),
    [repository],
  );

  const [summaries, setSummaries] = React.useState<ProjectSummary[]>([]);
  const [trash, setTrash] = React.useState<TrashedProjectSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [status, setStatus] = React.useState<ProjectsStatus>("idle");
  const [error, setError] = React.useState<string | null>(null);
  const [preservedOriginal, setPreservedOriginal] = React.useState<{
    fileName: string;
    bytes: Uint8Array;
    message: string;
  } | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, trashRes] = await Promise.all([repo.listProjects(), repo.listTrash()]);
      if (!res.ok) {
        throw res.error;
      }
      if (!trashRes.ok) {
        throw trashRes.error;
      }
      setSummaries(res.value);
      setTrash(trashRes.value);
    } catch (err) {
      setError(userMessage(err));
    } finally {
      setLoading(false);
    }
  }, [repo]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const createProject = React.useCallback(
    async (
      title: string,
      initialDocument?: Document,
      initialAssets?: readonly ProjectAssetDraft[],
    ): Promise<string | null> => {
      setStatus("saving");
      setError(null);
      try {
        const res = await repo.createProject({ title, initialDocument, initialAssets });
        if (!res.ok) {
          setError(userMessage(res.error));
          return null;
        }
        await load();
        return res.value.projectId;
      } catch (err) {
        setError(userMessage(err));
        return null;
      } finally {
        setStatus("idle");
      }
    },
    [repo, load],
  );

  const openProject = React.useCallback(
    async (projectId: string): Promise<LoadedProject | null> => {
      setError(null);
      try {
        const res = await repo.open(projectId);
        if (!res.ok) {
          setError(userMessage(res.error));
          return null;
        }
        return res.value;
      } catch (err) {
        setError(userMessage(err));
        return null;
      }
    },
    [repo],
  );

  const renameProject = React.useCallback(
    async (projectId: string, expectedRevision: number, title: string): Promise<boolean> => {
      setStatus("saving");
      setError(null);
      try {
        const res = await repo.renameProject({ projectId, expectedRevision, title });
        if (!res.ok) {
          setError(userMessage(res.error));
          return false;
        }
        await load();
        return true;
      } catch (err) {
        setError(userMessage(err));
        return false;
      } finally {
        setStatus("idle");
      }
    },
    [repo, load],
  );

  const updateProjectSettings = React.useCallback(
    async (
      projectId: string,
      expectedRevision: number,
      settings: { title?: string; artworkTheme?: ArtworkTheme },
    ): Promise<LoadedProject | null> => {
      setStatus("saving");
      setError(null);
      try {
        const res = await repo.updateProjectSettings({
          projectId,
          expectedRevision,
          ...(settings.title !== undefined ? { title: settings.title } : {}),
          ...(settings.artworkTheme !== undefined
            ? { artworkTheme: settings.artworkTheme }
            : {}),
        });
        if (!res.ok) {
          setError(userMessage(res.error));
          return null;
        }
        await load();
        return res.value;
      } catch (err) {
        setError(userMessage(err));
        return null;
      } finally {
        setStatus("idle");
      }
    },
    [repo, load],
  );

  const duplicateProject = React.useCallback(
    async (
      projectId: string,
      expectedRevision: number,
      title?: string,
    ): Promise<DuplicateProjectResult | null> => {
      setStatus("saving");
      setError(null);
      try {
        const res = await repo.duplicateProject({
          projectId,
          expectedRevision,
          ...(title !== undefined ? { newTitle: title } : {}),
        });
        if (!res.ok) {
          setError(userMessage(res.error));
          return null;
        }
        await load();
        return res.value;
      } catch (err) {
        setError(userMessage(err));
        return null;
      } finally {
        setStatus("idle");
      }
    },
    [repo, load],
  );

  const deleteProject = React.useCallback(
    async (projectId: string, expectedRevision: number): Promise<boolean> => {
      setStatus("saving");
      setError(null);
      try {
        const res = await repo.deleteProject({ projectId, expectedRevision });
        if (!res.ok) {
          setError(userMessage(res.error));
          return false;
        }
        await load();
        return true;
      } catch (err) {
        setError(userMessage(err));
        return false;
      } finally {
        setStatus("idle");
      }
    },
    [repo, load],
  );

  const moveProjectToTrash = React.useCallback(
    async (projectId: string, expectedRevision: number): Promise<boolean> => {
      setStatus("saving");
      setError(null);
      try {
        const res = await repo.moveProjectToTrash({ projectId, expectedRevision });
        if (!res.ok) {
          setError(userMessage(res.error));
          return false;
        }
        await load();
        return true;
      } catch (err) {
        setError(userMessage(err));
        return false;
      } finally {
        setStatus("idle");
      }
    },
    [repo, load],
  );

  const restoreFromTrash = React.useCallback(
    async (
      projectId: string,
      expectedTrashRevision: number,
    ): Promise<RestoreProjectResult | null> => {
      setStatus("saving");
      setError(null);
      try {
        const res = await repo.restoreProjectFromTrash({
          projectId,
          expectedTrashRevision,
        });
        if (!res.ok) {
          setError(userMessage(res.error));
          return null;
        }
        await load();
        return res.value;
      } catch (err) {
        setError(userMessage(err));
        return null;
      } finally {
        setStatus("idle");
      }
    },
    [repo, load],
  );

  const deleteTrashedProject = React.useCallback(
    async (projectId: string, expectedTrashRevision: number): Promise<boolean> => {
      setStatus("saving");
      setError(null);
      try {
        const res = await repo.deleteTrashedProject({ projectId, expectedTrashRevision });
        if (!res.ok) {
          setError(userMessage(res.error));
          return false;
        }
        await load();
        return true;
      } catch (err) {
        setError(userMessage(err));
        return false;
      } finally {
        setStatus("idle");
      }
    },
    [repo, load],
  );

  const clearPreservedOriginal = React.useCallback(() => {
    setPreservedOriginal(null);
  }, []);

  const restoreCopy = React.useCallback(async (file: File) => {
    setStatus("saving");
    setError(null);
    setPreservedOriginal(null);
    try {
      if (file.size > MAX_RECOVERY_BUNDLE_BYTES) {
        setError("Plik kopii jest za duży.");
        return;
      }
      const result = await repo.importRecovery({
        bundleOrJson: await file.text(),
        mode: "save_as_new",
        newProjectId: crypto.randomUUID(),
        newDocumentId: crypto.randomUUID(),
      });
      if (!result.ok) throw result.error;
      await load();
    } catch (err) {
      setError("Nie udało się odtworzyć kopii. " + userMessage(err));
    } finally {
      setStatus("idle");
    }
  }, [repo, load]);

  const importArchive = React.useCallback(
    async (file: File): Promise<{ projectId: string; title: string } | null> => {
      setStatus("saving");
      setError(null);
      setPreservedOriginal(null);
      try {
        if (file.size > MAX_ARCHIVE_BYTES) {
          setError("Plik archiwum .lhproj jest za duży.");
          return null;
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const result = await repo.importProjectArchive({ bytes });
        if (!result.ok) {
          const message = userMessage(result.error);
          if (result.error.code === "UNSUPPORTED_NEWER_FORMAT") {
            setPreservedOriginal({
              fileName: file.name || "archive.lhproj",
              bytes,
              message,
            });
          }
          setError(message);
          return null;
        }
        await load();
        return { projectId: result.value.projectId, title: result.value.title };
      } catch (err) {
        setError(userMessage(err));
        return null;
      } finally {
        setStatus("idle");
      }
    },
    [repo, load],
  );

  const exportRecoveryJson = React.useCallback(
    async (projectId: string): Promise<string | null> => {
      setError(null);
      try {
        const res = await repo.exportBackup({ projectId });
        if (!res.ok) {
          setError(userMessage(res.error));
          return null;
        }
        return res.value.json;
      } catch (err) {
        setError(userMessage(err));
        return null;
      }
    },
    [repo],
  );

  return {
    summaries,
    trash,
    loading,
    status,
    error,
    createProject,
    openProject,
    renameProject,
    updateProjectSettings,
    duplicateProject,
    deleteProject,
    moveProjectToTrash,
    restoreFromTrash,
    deleteTrashedProject,
    restoreCopy,
    importArchive,
    preservedOriginal,
    clearPreservedOriginal,
    exportRecoveryJson,
    refresh: load,
  };
}

export { type LoadedProject };
