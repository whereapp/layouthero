import { createId, parseId, type Document, type DocumentHistorySnapshot } from "@layouthero/core";
import { prepareProjectAsset } from "./assets.ts";
import {
  assertNoSecretLeakage,
  buildRecoveryBundle,
  createBlankDocument,
  storageErr,
  storageOk,
  validateAndSerializeDocument,
} from "./serialization.ts";
import type {
  CommitCheckpointInput,
  CommitResult,
  CreateProjectInput,
  DeleteProjectAssetInput,
  ExportBackupInput,
  ExportBackupResult,
  LoadedAsset,
  LoadedProject,
  NamedPointSnapshot,
  ProjectAssetList,
  ProjectSummary,
  PutProjectAssetInput,
  RenameProjectInput,
  StorageResult,
  UpdateProjectSettingsInput,
} from "./types.ts";

interface TemporaryRecord {
  projectId: string;
  documentId: string;
  title: string;
  formatVersion: Document["manifest"]["format_version"];
  document: Document;
  revision: number;
  documentRevision: number;
  history: DocumentHistorySnapshot | null;
  namedPoints: NamedPointSnapshot[];
  createdAt: string;
  updatedAt: string;
  writerTabId: string;
}

interface TemporaryAssetRecord extends LoadedAsset {
  bytes: Uint8Array;
}

const temporaryProjects = new Map<string, TemporaryRecord>();
const temporaryAssets = new Map<string, Map<string, TemporaryAssetRecord>>();

export function resetTemporaryRepositoryForTests(): void {
  temporaryProjects.clear();
  temporaryAssets.clear();
}

export interface TemporaryRepositoryOptions {
  tabId?: string;
  now?: () => Date;
}

function unavailable(operation: string): StorageResult<never> {
  return storageErr(
    "VALIDATION",
    `Operacja „${operation}” nie jest dostępna w trybie tymczasowym (dane tylko w pamięci karty).`,
  );
}

function toLoadedProject(record: TemporaryRecord): LoadedProject {
  return {
    projectId: record.projectId,
    documentId: record.documentId,
    title: record.title,
    document: structuredClone(record.document),
    revision: record.revision,
    documentRevision: record.documentRevision,
    writerTabId: record.writerTabId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    migrated: false,
    migrationBackup: null,
    history: record.history ? structuredClone(record.history) : null,
    namedPoints: structuredClone(record.namedPoints),
    journal: null,
  };
}

/**
 * RS17: conscious temporary mode used only when IndexedDB is denied.
 * Data lives in this tab's memory and is lost when the tab closes.
 */
export class TemporaryCheckpointRepository {
  private readonly tabId: string;
  private readonly now: () => Date;

  constructor(options: TemporaryRepositoryOptions = {}) {
    this.tabId = options.tabId ?? `temp-${createId().value}`;
    this.now = options.now ?? (() => new Date());
  }

  getTabId(): string {
    return this.tabId;
  }

  subscribeConflicts(): () => void {
    return () => undefined;
  }

  async close(): Promise<void> {
    // Memory is owned by the tab; close is a no-op.
  }

  async createProject(input: CreateProjectInput): Promise<StorageResult<LoadedProject>> {
    const blank = createBlankDocument(input, this.now());
    if (!blank.ok) return blank;
    const doc = blank.value;
    const projectId = doc.manifest.project_id.value;
    const assets = new Map<string, TemporaryAssetRecord>();
    if (input.initialAssets && input.initialAssets.length > 0) {
      for (const draft of input.initialAssets) {
        const prepared = await prepareProjectAsset(projectId, draft);
        if (!prepared.ok) return prepared;
        const nowIso = this.now().toISOString();
        assets.set(prepared.value.sha256, {
          ...prepared.value,
          createdAt: nowIso,
          updatedAt: nowIso,
        });
      }
    }
    const nowIso = this.now().toISOString();
    const record: TemporaryRecord = {
      projectId,
      documentId: doc.manifest.document_id.value,
      title: doc.manifest.title,
      formatVersion: doc.manifest.format_version,
      document: structuredClone(doc),
      revision: 1,
      documentRevision: doc.manifest.revision,
      history: null,
      namedPoints: [],
      createdAt: doc.manifest.created_at || nowIso,
      updatedAt: nowIso,
      writerTabId: this.tabId,
    };
    temporaryProjects.set(projectId, record);
    temporaryAssets.set(projectId, assets);
    return storageOk(toLoadedProject(record));
  }

  async open(projectId: string): Promise<StorageResult<LoadedProject>> {
    const record = temporaryProjects.get(projectId);
    if (!record) return storageErr("NOT_FOUND", `Project "${projectId}" not found in temporary mode`);
    return storageOk(toLoadedProject(record));
  }

  async reopen(projectId: string): Promise<StorageResult<LoadedProject>> {
    return this.open(projectId);
  }

  async readRevision(projectId: string): Promise<StorageResult<{ projectId: string; documentId: string; revision: number; documentRevision: number; writerTabId: string; updatedAt: string } | null>> {
    const record = temporaryProjects.get(projectId);
    if (!record) return storageOk(null);
    return storageOk({
      projectId,
      documentId: record.documentId,
      revision: record.revision,
      documentRevision: record.documentRevision,
      writerTabId: record.writerTabId,
      updatedAt: record.updatedAt,
    });
  }

  async listProjects(): Promise<StorageResult<ProjectSummary[]>> {
    const summaries: ProjectSummary[] = [];
    for (const record of temporaryProjects.values()) {
      let byteLength = 0;
      const serialized = validateAndSerializeDocument(record.document, record.projectId);
      if (serialized.ok) byteLength = serialized.value.byteLength;
      summaries.push({
        projectId: record.projectId,
        documentId: record.documentId,
        title: record.title,
        formatVersion: record.formatVersion,
        revision: record.revision,
        documentRevision: record.documentRevision,
        writerTabId: record.writerTabId,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
        byteLength,
      });
    }
    summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return storageOk(summaries);
  }

  async list(): Promise<StorageResult<ProjectSummary[]>> {
    return this.listProjects();
  }

  async listTrash(): Promise<StorageResult<[]>> {
    return storageOk([]);
  }

  async commit(input: CommitCheckpointInput): Promise<StorageResult<CommitResult>> {
    const record = temporaryProjects.get(input.projectId);
    if (!record) return storageErr("NOT_FOUND", `Project "${input.projectId}" not found in temporary mode`);
    if (input.expectedRevision !== null && record.revision !== input.expectedRevision) {
      return storageErr(
        "REVISION_CONFLICT",
        `Temporary project expected revision ${input.expectedRevision}, found ${record.revision}`,
      );
    }
    const serialized = validateAndSerializeDocument(input.document, input.projectId);
    if (!serialized.ok) return serialized;
    const doc = serialized.value.document;
    const nowIso = this.now().toISOString();
    record.revision += 1;
    record.documentRevision = doc.manifest.revision;
    record.title = doc.manifest.title;
    record.document = structuredClone(doc);
    record.history = input.history ? structuredClone(input.history) : null;
    record.namedPoints = input.namedPoints ? structuredClone([...input.namedPoints]) : [];
    record.updatedAt = nowIso;
    record.writerTabId = this.tabId;
    return storageOk({
      projectId: record.projectId,
      documentId: record.documentId,
      revision: record.revision,
      documentRevision: record.documentRevision,
      writerTabId: this.tabId,
      updatedAt: nowIso,
      byteLength: serialized.value.byteLength,
    });
  }

  async save(input: CommitCheckpointInput): Promise<StorageResult<CommitResult>> {
    return this.commit(input);
  }

  async listProjectAssets(projectId: string): Promise<StorageResult<ProjectAssetList>> {
    const assets = temporaryAssets.get(projectId);
    if (!temporaryProjects.has(projectId)) {
      return storageErr("NOT_FOUND", `Project "${projectId}" not found in temporary mode`);
    }
    const list: LoadedAsset[] = [];
    if (assets) {
      for (const asset of assets.values()) {
        const { bytes: _bytes, ...rest } = asset;
        void _bytes;
        list.push({ ...rest, bytes: new Uint8Array(asset.bytes) });
      }
    }
    return storageOk({ assets: list, rejected: [] });
  }

  async putProjectAsset(input: PutProjectAssetInput): Promise<StorageResult<LoadedAsset>> {
    if (!temporaryProjects.has(input.projectId)) {
      return storageErr("NOT_FOUND", `Project "${input.projectId}" not found in temporary mode`);
    }
    const prepared = await prepareProjectAsset(input.projectId, input.draft);
    if (!prepared.ok) return prepared;
    const nowIso = this.now().toISOString();
    const existing = temporaryAssets.get(input.projectId)?.get(prepared.value.sha256);
    const record: TemporaryAssetRecord = {
      ...prepared.value,
      bytes: new Uint8Array(prepared.value.bytes),
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso,
    };
    if (!temporaryAssets.has(input.projectId)) temporaryAssets.set(input.projectId, new Map());
    temporaryAssets.get(input.projectId)!.set(record.sha256, record);
    const { bytes: _bytes, ...loaded } = record;
    void _bytes;
    return storageOk({ ...loaded, bytes: new Uint8Array(record.bytes) });
  }

  async deleteProjectAsset(input: DeleteProjectAssetInput): Promise<StorageResult<{ sha256: string }>> {
    const assets = temporaryAssets.get(input.projectId);
    if (!assets || !assets.delete(input.sha256)) {
      return storageErr("NOT_FOUND", `Asset "${input.sha256}" not found in temporary mode`);
    }
    return storageOk({ sha256: input.sha256 });
  }

  async exportBackup(input: ExportBackupInput): Promise<StorageResult<ExportBackupResult>> {
    const record = temporaryProjects.get(input.projectId);
    if (!record && !input.unsavedDocument) {
      return storageErr("NOT_FOUND", `Project "${input.projectId}" not found in temporary mode`);
    }
    let committedFallback: ExportBackupResult["bundle"]["committedFallback"] = null;
    if (record) {
      const serializedFallback = validateAndSerializeDocument(record.document, input.projectId);
      if (serializedFallback.ok) {
        committedFallback = {
          storageRevision: record.revision,
          documentRevision: record.documentRevision,
          updatedAt: record.updatedAt,
          documentJson: serializedFallback.value.json,
        };
      }
    }
    const activeDocument = input.unsavedDocument ?? record!.document;
    const built = buildRecoveryBundle({
      projectId: input.projectId,
      activeDocument,
      source: input.unsavedDocument ? "unsaved" : "committed",
      baseRevision: input.baseRevision ?? record?.revision ?? null,
      reason: input.reason,
      committedFallback,
      exportedAt: this.now().toISOString(),
    });
    if (!built.ok) return built;
    return storageOk({
      bundle: built.value.bundle,
      json: built.value.json,
      byteLength: built.value.byteLength,
    });
  }

  async renameProject(input: RenameProjectInput): Promise<StorageResult<LoadedProject>> {
    const record = temporaryProjects.get(input.projectId);
    if (!record) return storageErr("NOT_FOUND", `Project "${input.projectId}" not found in temporary mode`);
    if (record.revision !== input.expectedRevision) {
      return storageErr(
        "REVISION_CONFLICT",
        `Temporary project expected revision ${input.expectedRevision}, found ${record.revision}`,
      );
    }
    const title = input.title.trim();
    if (!title) return storageErr("VALIDATION", "Project title cannot be empty");
    const secretErr = assertNoSecretLeakage(title, "project.title");
    if (secretErr) return { ok: false, error: secretErr };
    const next = structuredClone(record.document);
    next.manifest.title = title;
    next.manifest.revision = record.documentRevision + 1;
    next.manifest.updated_at = this.now().toISOString();
    const committed = await this.commit({
      projectId: input.projectId,
      expectedRevision: input.expectedRevision,
      document: next,
      history: record.history,
      namedPoints: record.namedPoints,
    });
    if (!committed.ok) return committed;
    return this.open(input.projectId);
  }

  async updateProjectSettings(input: UpdateProjectSettingsInput): Promise<StorageResult<LoadedProject>> {
    const record = temporaryProjects.get(input.projectId);
    if (!record) return storageErr("NOT_FOUND", `Project "${input.projectId}" not found in temporary mode`);
    if (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 1) {
      return storageErr(
        "VALIDATION",
        `expectedRevision must be a positive integer, got ${String(input.expectedRevision)}`,
      );
    }
    if (record.revision !== input.expectedRevision) {
      return storageErr(
        "REVISION_CONFLICT",
        `Temporary project expected revision ${input.expectedRevision}, found ${record.revision}`,
      );
    }
    if (input.title === undefined && input.artworkTheme === undefined) {
      return storageErr("VALIDATION", "No project settings to update");
    }
    const next = structuredClone(record.document);
    if (input.title !== undefined) {
      const title = input.title.trim();
      if (!title) return storageErr("VALIDATION", "Project title cannot be empty");
      const secretErr = assertNoSecretLeakage(title, "project.title");
      if (secretErr) return { ok: false, error: secretErr };
      next.manifest.title = title;
    }
    if (input.artworkTheme !== undefined) {
      if (input.artworkTheme !== "light" && input.artworkTheme !== "dark") {
        return storageErr("VALIDATION", `artworkTheme must be "light" or "dark", got ${String(input.artworkTheme)}`);
      }
      next.manifest.artwork_theme = input.artworkTheme;
    }
    next.manifest.revision = record.documentRevision + 1;
    next.manifest.updated_at = this.now().toISOString();
    const committed = await this.commit({
      projectId: input.projectId,
      expectedRevision: input.expectedRevision,
      document: next,
      history: record.history,
      namedPoints: record.namedPoints,
    });
    if (!committed.ok) return committed;
    return this.open(input.projectId);
  }

  async duplicateProject(): Promise<StorageResult<never>> {
    return unavailable("duplicateProject");
  }

  async deleteProject(): Promise<StorageResult<never>> {
    return unavailable("deleteProject");
  }

  async moveProjectToTrash(): Promise<StorageResult<never>> {
    return unavailable("moveProjectToTrash");
  }

  async restoreProjectFromTrash(): Promise<StorageResult<never>> {
    return unavailable("restoreProjectFromTrash");
  }

  async deleteTrashedProject(): Promise<StorageResult<never>> {
    return unavailable("deleteTrashedProject");
  }

  async recover(): Promise<StorageResult<never>> {
    return unavailable("recover");
  }

  async importRecovery(): Promise<StorageResult<never>> {
    return storageErr(
      "INDEXEDDB_UNAVAILABLE",
      "Odtwarzanie kopii nie jest dostępne w trybie tymczasowym. Wyłącz tryb tymczasowy po odblokowaniu IndexedDB.",
    );
  }

  async importProjectArchive(): Promise<StorageResult<never>> {
    return unavailable("importProjectArchive");
  }

  async copyNamedPoint(): Promise<StorageResult<never>> {
    return unavailable("copyNamedPoint");
  }

  async reviewAssetReferences(): Promise<StorageResult<never>> {
    return unavailable("reviewAssetReferences");
  }

  async listSharedAssets(): Promise<StorageResult<never>> {
    return unavailable("listSharedAssets");
  }

  parseIdOrNull(value: string): string | null {
    try {
      return parseId(value).value;
    } catch {
      return null;
    }
  }
}

export function createTemporaryRepository(
  options?: TemporaryRepositoryOptions,
): TemporaryCheckpointRepository {
  return new TemporaryCheckpointRepository(options);
}
