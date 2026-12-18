import { isValidId, parseId, validateStrict, type Document } from "@layouthero/core";
import {
  assertNoSecretLeakage,
  buildRecoveryBundle,
  createBlankDocument,
  deserializeAndValidateDocument,
  generateTabId,
  parseRecoveryBundle,
  storageErr,
  storageOk,
  utf8ByteLength,
  validateAndSerializeDocument,
} from "./serialization.ts";
import {
  DEFAULT_BROADCAST_CHANNEL,
  DEFAULT_DB_NAME,
  DEFAULT_MAX_CHECKPOINTS,
  STORAGE_SCHEMA_VERSION,
  StorageError,
  type BeforeCommitHookContext,
  type BroadcastChannelFactory,
  type BroadcastChannelLike,
  type CommitCheckpointInput,
  type CommitResult,
  type ConflictListener,
  type ConflictNotification,
  type CreateProjectInput,
  type DeleteProjectInput,
  type DeleteProjectResult,
  type ExportBackupInput,
  type ExportBackupResult,
  type ImportRecoveryInput,
  type IndexedDbRepositoryOptions,
  type LoadedProject,
  type ProjectSummary,
  type RecoverResult,
  type RecoveryCommittedFallback,
  type RenameProjectInput,
  type RevisionInfo,
  type StorageResult,
  type StoredCheckpointRecord,
  type StoredProjectRecord,
} from "./types.ts";

const IDB_VERSION = 1;
const STORE_PROJECTS = "projects";
const STORE_CHECKPOINTS = "checkpoints";
const INDEX_PROJECTS_UPDATED_AT = "updatedAt";
const INDEX_CHECKPOINTS_PROJECT_ID = "projectId";

function defaultBroadcastChannelFactory(name: string): BroadcastChannelLike | null {
  if (typeof BroadcastChannel === "undefined") {
    return null;
  }
  try {
    const channel = new BroadcastChannel(name);
    let handler: ((event: { data: unknown }) => void) | null = null;
    channel.onmessage = (ev) => {
      handler?.({ data: ev.data });
    };
    return {
      postMessage(message: unknown) {
        channel.postMessage(message);
      },
      close() {
        channel.close();
      },
      get onmessage() {
        return handler;
      },
      set onmessage(next) {
        handler = next;
      },
    };
  } catch {
    return null;
  }
}

function resolveDefaultIndexedDb(): IDBFactory | undefined {
  if (typeof globalThis !== "undefined" && "indexedDB" in globalThis) {
    return (globalThis as { indexedDB?: IDBFactory }).indexedDB;
  }
  return undefined;
}

function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  const maybeDom = err as { name?: string; code?: number; message?: string };
  if (maybeDom.name === "QuotaExceededError" || maybeDom.name === "NS_ERROR_DOM_QUOTA_REACHED") {
    return true;
  }
  if (maybeDom.code === 22 || maybeDom.code === 1014) {
    return true;
  }
  return false;
}

function classifyTransactionError(err: unknown, fallbackMessage: string): StorageError {
  if (err instanceof StorageError) {
    return err;
  }
  if (isQuotaExceededError(err)) {
    return new StorageError(
      "QUOTA_EXCEEDED",
      "IndexedDB storage quota exceeded while saving checkpoint",
      undefined,
      err
    );
  }
  if (err && typeof err === "object") {
    const name = (err as { name?: string }).name;
    const message = (err as { message?: string }).message;
    if (name === "AbortError" || name === "TransactionInactiveError") {
      return new StorageError(
        "TRANSACTION_ABORTED",
        message ? `IndexedDB transaction aborted: ${message}` : "IndexedDB transaction aborted",
        { errorName: name },
        err
      );
    }
    return new StorageError(
      "IO_FAILURE",
      message ? `${fallbackMessage}: ${message}` : fallbackMessage,
      { errorName: name },
      err
    );
  }
  return new StorageError("IO_FAILURE", fallbackMessage, undefined, err);
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });
}

function isValidStoredProjectRecord(raw: unknown): raw is StoredProjectRecord {
  if (!raw || typeof raw !== "object") return false;
  const r = raw as Record<string, unknown>;
  return (
    r.schemaVersion === STORAGE_SCHEMA_VERSION &&
    typeof r.projectId === "string" &&
    typeof r.documentId === "string" &&
    typeof r.title === "string" &&
    typeof r.formatVersion === "number" &&
    typeof r.storageRevision === "number" &&
    Number.isInteger(r.storageRevision) &&
    r.storageRevision >= 1 &&
    typeof r.documentRevision === "number" &&
    typeof r.documentJson === "string" &&
    typeof r.writerTabId === "string" &&
    typeof r.createdAt === "string" &&
    typeof r.updatedAt === "string"
  );
}

export class IndexedDbCheckpointRepository {
  private readonly dbName: string;
  private readonly tabId: string;
  private readonly maxCheckpointsPerProject: number;
  private readonly idbFactory: IDBFactory | undefined;
  private readonly broadcastChannelName: string | null;
  private readonly broadcastChannelFactory: BroadcastChannelFactory;
  private readonly onVersionChangeCallback?: () => void;
  private readonly onBeforeCommitCallback?: (context: BeforeCommitHookContext) => void;
  private readonly now: () => Date;

  private dbPromise: Promise<StorageResult<IDBDatabase>> | null = null;
  private channel: BroadcastChannelLike | null = null;
  private readonly listeners = new Set<ConflictListener>();
  private closed = false;

  constructor(options: IndexedDbRepositoryOptions = {}) {
    this.dbName = options.dbName ?? DEFAULT_DB_NAME;
    this.tabId = options.tabId ?? generateTabId();
    this.maxCheckpointsPerProject =
      options.maxCheckpointsPerProject ?? DEFAULT_MAX_CHECKPOINTS;
    this.idbFactory = options.indexedDB ?? resolveDefaultIndexedDb();
    this.broadcastChannelName =
      options.broadcastChannelName === undefined
        ? DEFAULT_BROADCAST_CHANNEL
        : options.broadcastChannelName;
    this.broadcastChannelFactory =
      options.broadcastChannelFactory ?? defaultBroadcastChannelFactory;
    this.onVersionChangeCallback = options.onVersionChange;
    this.onBeforeCommitCallback = options.onBeforeCommit;
    this.now = options.now ?? (() => new Date());

    this.initBroadcastChannel();
  }

  getTabId(): string {
    return this.tabId;
  }

  private initBroadcastChannel(): void {
    if (!this.broadcastChannelName) return;
    const ch = this.broadcastChannelFactory(this.broadcastChannelName);
    if (!ch) return;
    ch.onmessage = (event) => {
      const data = event.data as Partial<ConflictNotification> | null;
      if (!data || typeof data !== "object") return;
      if (
        (data.type === "checkpoint-committed" || data.type === "project-deleted") &&
        typeof data.projectId === "string" &&
        typeof data.writerTabId === "string" &&
        data.writerTabId !== this.tabId
      ) {
        const notification: ConflictNotification = {
          type: data.type,
          projectId: data.projectId,
          revision: typeof data.revision === "number" ? data.revision : null,
          writerTabId: data.writerTabId,
          updatedAt:
            typeof data.updatedAt === "string" ? data.updatedAt : this.now().toISOString(),
        };
        for (const listener of this.listeners) {
          listener(notification);
        }
      }
    };
    this.channel = ch;
  }

  subscribeConflicts(listener: ConflictListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private broadcastNotification(notification: ConflictNotification): void {
    if (!this.channel) return;
    try {
      this.channel.postMessage(notification);
    } catch {
      // Cross-tab BroadcastChannel is best-effort; CAS in IDB remains authoritative.
    }
  }

  async openDatabase(): Promise<StorageResult<IDBDatabase>> {
    if (this.closed) {
      this.closed = false;
      this.initBroadcastChannel();
    }
    if (this.dbPromise) {
      return this.dbPromise;
    }

    if (!this.idbFactory) {
      return storageErr(
        "INDEXEDDB_UNAVAILABLE",
        "IndexedDB is not available in this environment"
      );
    }

    const factory = this.idbFactory;
    this.dbPromise = new Promise<StorageResult<IDBDatabase>>((resolve) => {
      let settled = false;
      const settle = (res: StorageResult<IDBDatabase>) => {
        if (settled) return;
        settled = true;
        if (!res.ok) {
          this.dbPromise = null;
        }
        resolve(res);
      };

      let openReq: IDBOpenDBRequest;
      try {
        openReq = factory.open(this.dbName, IDB_VERSION);
      } catch (cause) {
        settle({
          ok: false,
          error: classifyTransactionError(cause, "Failed to open IndexedDB"),
        });
        return;
      }

      openReq.onupgradeneeded = () => {
        const db = openReq.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          const projectsStore = db.createObjectStore(STORE_PROJECTS, {
            keyPath: "projectId",
          });
          projectsStore.createIndex(INDEX_PROJECTS_UPDATED_AT, "updatedAt", {
            unique: false,
          });
        }
        if (!db.objectStoreNames.contains(STORE_CHECKPOINTS)) {
          const checkpointsStore = db.createObjectStore(STORE_CHECKPOINTS, {
            keyPath: "checkpointKey",
          });
          checkpointsStore.createIndex(INDEX_CHECKPOINTS_PROJECT_ID, "projectId", {
            unique: false,
          });
        }
      };

      openReq.onblocked = () => {
        settle(
          storageErr(
            "DB_BLOCKED",
            `Opening IndexedDB "${this.dbName}" was blocked by another open tab or connection`
          )
        );
      };

      openReq.onerror = () => {
        settle({
          ok: false,
          error: classifyTransactionError(openReq.error, "Failed to open IndexedDB"),
        });
      };

      openReq.onsuccess = () => {
        const db = openReq.result;
        db.onversionchange = () => {
          db.close();
          this.dbPromise = null;
          this.onVersionChangeCallback?.();
        };
        db.onclose = () => {
          this.dbPromise = null;
        };
        settle(storageOk(db));
      };
    });

    return this.dbPromise;
  }

  async close(): Promise<void> {
    this.closed = true;
    const pending = this.dbPromise;
    this.dbPromise = null;
    if (this.channel) {
      try {
        this.channel.close();
      } catch {
        // ignore close errors
      }
      this.channel = null;
    }
    if (pending) {
      const res = await pending;
      if (res.ok) {
        try {
          res.value.close();
        } catch {
          // ignore close errors
        }
      }
    }
  }

  private async withTransaction<T>(
    storeNames: string[],
    mode: IDBTransactionMode,
    executor: (tx: IDBTransaction) => Promise<StorageResult<T>>
  ): Promise<StorageResult<T>> {
    const dbRes = await this.openDatabase();
    if (!dbRes.ok) {
      return dbRes;
    }
    const db = dbRes.value;

    return new Promise<StorageResult<T>>((resolve) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(storeNames, mode);
      } catch (cause) {
        const msg = cause instanceof Error ? cause.message : String(cause);
        if (msg.includes("closing") || (cause as { name?: string })?.name === "InvalidStateError") {
          this.dbPromise = null;
        }
        resolve({
          ok: false,
          error: classifyTransactionError(cause, "Failed to start IndexedDB transaction"),
        });
        return;
      }

      let settled = false;
      let capturedError: StorageError | unknown = null;
      let executorResult: StorageResult<T> | null = null;
      let executorThrew: unknown = null;
      let hasExecutorThrew = false;
      let txCompleted = false;

      const finish = (result: StorageResult<T>) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      const executorPromise = executor(tx)
        .then((res) => {
          executorResult = res;
          if (!res.ok) {
            capturedError = res.error;
            try {
              tx.abort();
            } catch {
              finish(res);
            }
            return;
          }
          if (txCompleted) {
            finish(res);
          }
        })
        .catch((err) => {
          capturedError = err;
          executorThrew = err;
          hasExecutorThrew = true;
          try {
            tx.abort();
          } catch {
            finish({
              ok: false,
              error: classifyTransactionError(err, "IndexedDB transaction failed"),
            });
            return;
          }
          if (txCompleted) {
            finish({
              ok: false,
              error: classifyTransactionError(err, "IndexedDB transaction failed"),
            });
          }
        });

      tx.oncomplete = () => {
        txCompleted = true;
        if (executorResult) {
          finish(executorResult);
          return;
        }
        void executorPromise.then(() => {
          if (settled) return;
          if (executorResult) {
            finish(executorResult);
          } else if (hasExecutorThrew) {
            finish({
              ok: false,
              error: classifyTransactionError(executorThrew, "IndexedDB transaction failed"),
            });
          } else {
            finish(
              storageErr(
                "IO_FAILURE",
                "IndexedDB transaction completed without producing a result"
              )
            );
          }
        });
      };

      tx.onerror = () => {
        if (!capturedError) {
          capturedError = tx.error;
        }
      };

      tx.onabort = () => {
        if (executorResult && !executorResult.ok) {
          finish(executorResult);
          return;
        }
        const reason = capturedError ?? tx.error;
        if (reason instanceof StorageError) {
          finish({ ok: false, error: reason });
          return;
        }
        if (reason) {
          finish({
            ok: false,
            error: classifyTransactionError(reason, "IndexedDB transaction aborted"),
          });
          return;
        }
        finish(
          storageErr(
            "TRANSACTION_ABORTED",
            "IndexedDB transaction was aborted before completion"
          )
        );
      };
    });
  }

  async createProject(input: CreateProjectInput): Promise<StorageResult<LoadedProject>> {
    const blankRes = createBlankDocument(input, this.now());
    if (!blankRes.ok) {
      return blankRes;
    }
    const doc = blankRes.value;
    const projectId = doc.manifest.project_id.value;

    const commitRes = await this.commit({
      projectId,
      expectedRevision: null,
      document: doc,
    });
    if (!commitRes.ok) {
      return commitRes;
    }

    return storageOk({
      projectId,
      documentId: doc.manifest.document_id.value,
      title: doc.manifest.title,
      document: doc,
      revision: commitRes.value.revision,
      documentRevision: doc.manifest.revision,
      writerTabId: commitRes.value.writerTabId,
      createdAt: doc.manifest.created_at,
      updatedAt: commitRes.value.updatedAt,
      migrated: false,
      migrationBackup: null,
    });
  }

  async open(projectId: string): Promise<StorageResult<LoadedProject>> {
    if (!isValidId(projectId)) {
      return storageErr("VALIDATION", `Invalid projectId "${projectId}"`);
    }

    const txRes = await this.withTransaction<StoredProjectRecord | undefined>(
      [STORE_PROJECTS],
      "readonly",
      async (tx) => {
        const store = tx.objectStore(STORE_PROJECTS);
        const record = await requestToPromise<unknown>(store.get(projectId));
        if (record === undefined) {
          return storageOk(undefined);
        }
        if (!isValidStoredProjectRecord(record)) {
          return storageErr(
            "CORRUPTED_DATA",
            `Stored project record for "${projectId}" has invalid metadata`
          );
        }
        return storageOk(record);
      }
    );

    if (!txRes.ok) {
      return txRes;
    }
    if (!txRes.value) {
      return storageErr("NOT_FOUND", `Project "${projectId}" was not found`, { projectId });
    }

    return this.recordToLoadedProject(txRes.value);
  }

  async reopen(projectId: string): Promise<StorageResult<LoadedProject>> {
    // Force a fresh IndexedDB read and re-validation from disk.
    await this.closeDatabaseConnectionOnly();
    return this.open(projectId);
  }

  private async closeDatabaseConnectionOnly(): Promise<void> {
    const pending = this.dbPromise;
    this.dbPromise = null;
    if (pending) {
      const res = await pending;
      if (res.ok) {
        try {
          res.value.close();
        } catch {
          // ignore
        }
      }
    }
  }

  private recordToLoadedProject(record: StoredProjectRecord): StorageResult<LoadedProject> {
    const decoded = deserializeAndValidateDocument(record.documentJson, record.projectId);
    if (!decoded.ok) {
      return decoded;
    }
    return storageOk({
      projectId: record.projectId,
      documentId: decoded.value.document.manifest.document_id.value,
      title: decoded.value.document.manifest.title,
      document: decoded.value.document,
      revision: record.storageRevision,
      documentRevision: decoded.value.document.manifest.revision,
      writerTabId: record.writerTabId,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      migrated: decoded.value.migrated,
      migrationBackup: decoded.value.backup,
    });
  }

  async readRevision(projectId: string): Promise<StorageResult<RevisionInfo | null>> {
    if (!isValidId(projectId)) {
      return storageErr("VALIDATION", `Invalid projectId "${projectId}"`);
    }

    return this.withTransaction<RevisionInfo | null>(
      [STORE_PROJECTS],
      "readonly",
      async (tx) => {
        const store = tx.objectStore(STORE_PROJECTS);
        const record = await requestToPromise<unknown>(store.get(projectId));
        if (record === undefined) {
          return storageOk(null);
        }
        if (!isValidStoredProjectRecord(record)) {
          return storageErr(
            "CORRUPTED_DATA",
            `Stored project record for "${projectId}" has invalid metadata`
          );
        }
        return storageOk({
          projectId: record.projectId,
          documentId: record.documentId,
          revision: record.storageRevision,
          documentRevision: record.documentRevision,
          writerTabId: record.writerTabId,
          updatedAt: record.updatedAt,
        });
      }
    );
  }

  async save(input: CommitCheckpointInput): Promise<StorageResult<CommitResult>> {
    return this.commit(input);
  }

  async commit(input: CommitCheckpointInput): Promise<StorageResult<CommitResult>> {
    if (!isValidId(input.projectId)) {
      return storageErr("VALIDATION", `Invalid projectId "${input.projectId}"`);
    }
    if (
      input.expectedRevision !== null &&
      (!Number.isInteger(input.expectedRevision) || input.expectedRevision < 0)
    ) {
      return storageErr(
        "VALIDATION",
        `expectedRevision must be null or a non-negative integer, got ${String(input.expectedRevision)}`
      );
    }

    const serialized = validateAndSerializeDocument(input.document, input.projectId);
    if (!serialized.ok) {
      return serialized;
    }

    const { document: validDoc, json: documentJson, byteLength } = serialized.value;
    const nowIso = this.now().toISOString();

    const txRes = await this.withTransaction<CommitResult>(
      [STORE_PROJECTS, STORE_CHECKPOINTS],
      "readwrite",
      async (tx) => {
        const projectsStore = tx.objectStore(STORE_PROJECTS);
        const checkpointsStore = tx.objectStore(STORE_CHECKPOINTS);

        const rawExisting = await requestToPromise<unknown>(projectsStore.get(input.projectId));

        let nextStorageRevision: number;
        let createdAt = validDoc.manifest.created_at || nowIso;

        if (rawExisting === undefined) {
          if (input.expectedRevision !== null && input.expectedRevision !== 0) {
            return storageErr(
              "NOT_FOUND",
              `Cannot commit expectedRevision ${input.expectedRevision}: project "${input.projectId}" does not exist or was deleted`,
              { projectId: input.projectId, expectedRevision: input.expectedRevision }
            );
          }
          nextStorageRevision = 1;
        } else {
          if (!isValidStoredProjectRecord(rawExisting)) {
            return storageErr(
              "CORRUPTED_DATA",
              `Existing project record for "${input.projectId}" is corrupted`
            );
          }

          if (input.expectedRevision === null || input.expectedRevision === 0) {
            if (rawExisting.writerTabId !== this.tabId) {
              return storageErr(
                "TAB_CONFLICT",
                `Another tab ("${rawExisting.writerTabId}") already created project "${input.projectId}" at revision ${rawExisting.storageRevision}`,
                {
                  projectId: input.projectId,
                  expectedRevision: input.expectedRevision,
                  currentRevision: rawExisting.storageRevision,
                  currentWriterTabId: rawExisting.writerTabId,
                  localTabId: this.tabId,
                  currentUpdatedAt: rawExisting.updatedAt,
                }
              );
            }
            return storageErr(
              "REVISION_CONFLICT",
              `Project "${input.projectId}" already exists at revision ${rawExisting.storageRevision}`,
              {
                projectId: input.projectId,
                expectedRevision: input.expectedRevision,
                currentRevision: rawExisting.storageRevision,
                localTabId: this.tabId,
              }
            );
          }

          if (rawExisting.storageRevision !== input.expectedRevision) {
            if (rawExisting.writerTabId !== this.tabId) {
              return storageErr(
                "TAB_CONFLICT",
                `Tab conflict on "${input.projectId}": expected revision ${input.expectedRevision}, but tab "${rawExisting.writerTabId}" already committed revision ${rawExisting.storageRevision}`,
                {
                  projectId: input.projectId,
                  expectedRevision: input.expectedRevision,
                  currentRevision: rawExisting.storageRevision,
                  currentWriterTabId: rawExisting.writerTabId,
                  localTabId: this.tabId,
                  currentUpdatedAt: rawExisting.updatedAt,
                }
              );
            }
            return storageErr(
              "REVISION_CONFLICT",
              `Stale revision conflict on "${input.projectId}": expected ${input.expectedRevision}, current is ${rawExisting.storageRevision}`,
              {
                projectId: input.projectId,
                expectedRevision: input.expectedRevision,
                currentRevision: rawExisting.storageRevision,
                localTabId: this.tabId,
              }
            );
          }

          nextStorageRevision = rawExisting.storageRevision + 1;
          createdAt = rawExisting.createdAt;
        }

        const nextRecord: StoredProjectRecord = {
          schemaVersion: STORAGE_SCHEMA_VERSION,
          projectId: input.projectId,
          documentId: validDoc.manifest.document_id.value,
          title: validDoc.manifest.title,
          formatVersion: validDoc.manifest.format_version,
          storageRevision: nextStorageRevision,
          documentRevision: validDoc.manifest.revision,
          documentJson,
          writerTabId: this.tabId,
          createdAt,
          updatedAt: nowIso,
        };

        const checkpointRecord: StoredCheckpointRecord = {
          checkpointKey: `${input.projectId}:${nextStorageRevision}`,
          schemaVersion: STORAGE_SCHEMA_VERSION,
          projectId: input.projectId,
          documentId: validDoc.manifest.document_id.value,
          storageRevision: nextStorageRevision,
          documentRevision: validDoc.manifest.revision,
          documentJson,
          writerTabId: this.tabId,
          createdAt: nowIso,
        };

        await requestToPromise(projectsStore.put(nextRecord));
        await requestToPromise(checkpointsStore.put(checkpointRecord));

        if (this.maxCheckpointsPerProject > 0) {
          const checkpointsIndex = checkpointsStore.index(INDEX_CHECKPOINTS_PROJECT_ID);
          const allCheckpoints = await requestToPromise<StoredCheckpointRecord[]>(
            checkpointsIndex.getAll(input.projectId)
          );
          if (allCheckpoints.length > this.maxCheckpointsPerProject) {
            allCheckpoints.sort((a, b) => a.storageRevision - b.storageRevision);
            const excess = allCheckpoints.length - this.maxCheckpointsPerProject;
            for (let i = 0; i < excess; i++) {
              await requestToPromise(checkpointsStore.delete(allCheckpoints[i].checkpointKey));
            }
          }
        }

        if (this.onBeforeCommitCallback) {
          this.onBeforeCommitCallback({
            projectId: input.projectId,
            nextRevision: nextStorageRevision,
            byteLength,
            transaction: tx,
          });
        }

        return storageOk({
          projectId: input.projectId,
          documentId: nextRecord.documentId,
          revision: nextStorageRevision,
          documentRevision: nextRecord.documentRevision,
          writerTabId: this.tabId,
          updatedAt: nowIso,
          byteLength,
        });
      }
    );

    if (txRes.ok) {
      this.broadcastNotification({
        type: "checkpoint-committed",
        projectId: txRes.value.projectId,
        revision: txRes.value.revision,
        writerTabId: this.tabId,
        updatedAt: txRes.value.updatedAt,
      });
    }

    return txRes;
  }

  async list(): Promise<StorageResult<ProjectSummary[]>> {
    return this.listProjects();
  }

  async listProjects(): Promise<StorageResult<ProjectSummary[]>> {
    const txRes = await this.withTransaction<ProjectSummary[]>(
      [STORE_PROJECTS],
      "readonly",
      async (tx) => {
        const store = tx.objectStore(STORE_PROJECTS);
        const rawList = await requestToPromise<unknown[]>(store.getAll());
        const summaries: ProjectSummary[] = [];
        for (const item of rawList) {
          if (!isValidStoredProjectRecord(item)) {
            continue;
          }
          summaries.push({
            projectId: item.projectId,
            documentId: item.documentId,
            title: item.title,
            formatVersion: item.formatVersion,
            revision: item.storageRevision,
            documentRevision: item.documentRevision,
            writerTabId: item.writerTabId,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt,
            byteLength: utf8ByteLength(item.documentJson),
          });
        }
        summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        return storageOk(summaries);
      }
    );

    return txRes;
  }

  async renameProject(input: RenameProjectInput): Promise<StorageResult<LoadedProject>> {
    if (!isValidId(input.projectId)) {
      return storageErr("VALIDATION", `Invalid projectId "${input.projectId}"`);
    }
    const trimmedTitle = input.title.trim();
    if (trimmedTitle.length === 0) {
      return storageErr("VALIDATION", "Project title cannot be empty");
    }
    const secretErr = assertNoSecretLeakage(trimmedTitle, "project.title");
    if (secretErr) {
      return { ok: false, error: secretErr };
    }

    const current = await this.open(input.projectId);
    if (!current.ok) {
      return current;
    }

    const updatedDoc: Document = structuredClone(current.value.document);
    updatedDoc.manifest.title = trimmedTitle;
    updatedDoc.manifest.updated_at = this.now().toISOString();
    updatedDoc.manifest.revision = current.value.documentRevision + 1;

    const commitRes = await this.commit({
      projectId: input.projectId,
      expectedRevision: input.expectedRevision,
      document: updatedDoc,
    });
    if (!commitRes.ok) {
      return commitRes;
    }

    return storageOk({
      projectId: input.projectId,
      documentId: updatedDoc.manifest.document_id.value,
      title: updatedDoc.manifest.title,
      document: updatedDoc,
      revision: commitRes.value.revision,
      documentRevision: updatedDoc.manifest.revision,
      writerTabId: commitRes.value.writerTabId,
      createdAt: current.value.createdAt,
      updatedAt: commitRes.value.updatedAt,
      migrated: current.value.migrated,
      migrationBackup: current.value.migrationBackup,
    });
  }

  async deleteProject(input: DeleteProjectInput): Promise<StorageResult<DeleteProjectResult>> {
    if (!isValidId(input.projectId)) {
      return storageErr("VALIDATION", `Invalid projectId "${input.projectId}"`);
    }

    const txRes = await this.withTransaction<DeleteProjectResult>(
      [STORE_PROJECTS, STORE_CHECKPOINTS],
      "readwrite",
      async (tx) => {
        const projectsStore = tx.objectStore(STORE_PROJECTS);
        const checkpointsStore = tx.objectStore(STORE_CHECKPOINTS);

        const rawExisting = await requestToPromise<unknown>(projectsStore.get(input.projectId));
        if (rawExisting === undefined) {
          return storageErr("NOT_FOUND", `Project "${input.projectId}" was not found`, {
            projectId: input.projectId,
          });
        }

        if (input.expectedRevision !== undefined && isValidStoredProjectRecord(rawExisting)) {
          if (rawExisting.storageRevision !== input.expectedRevision) {
            if (rawExisting.writerTabId !== this.tabId) {
              return storageErr(
                "TAB_CONFLICT",
                `Tab conflict deleting "${input.projectId}": expected revision ${input.expectedRevision}, current is ${rawExisting.storageRevision} from tab "${rawExisting.writerTabId}"`,
                {
                  projectId: input.projectId,
                  expectedRevision: input.expectedRevision,
                  currentRevision: rawExisting.storageRevision,
                  currentWriterTabId: rawExisting.writerTabId,
                  localTabId: this.tabId,
                }
              );
            }
            return storageErr(
              "REVISION_CONFLICT",
              `Revision conflict deleting "${input.projectId}": expected ${input.expectedRevision}, current is ${rawExisting.storageRevision}`,
              {
                projectId: input.projectId,
                expectedRevision: input.expectedRevision,
                currentRevision: rawExisting.storageRevision,
              }
            );
          }
        }

        await requestToPromise(projectsStore.delete(input.projectId));
        const checkpointsIndex = checkpointsStore.index(INDEX_CHECKPOINTS_PROJECT_ID);
        const checkpoints = await requestToPromise<StoredCheckpointRecord[]>(
          checkpointsIndex.getAll(input.projectId)
        );
        for (const cp of checkpoints) {
          await requestToPromise(checkpointsStore.delete(cp.checkpointKey));
        }

        return storageOk({
          projectId: input.projectId,
          deletedCheckpoints: checkpoints.length,
        });
      }
    );

    if (txRes.ok) {
      this.broadcastNotification({
        type: "project-deleted",
        projectId: input.projectId,
        revision: null,
        writerTabId: this.tabId,
        updatedAt: this.now().toISOString(),
      });
    }

    return txRes;
  }

  async recover(projectId: string): Promise<StorageResult<RecoverResult>> {
    if (!isValidId(projectId)) {
      return storageErr("VALIDATION", `Invalid projectId "${projectId}"`);
    }

    const txRes = await this.withTransaction<{
      projectRecord: unknown;
      checkpoints: StoredCheckpointRecord[];
    }>([STORE_PROJECTS, STORE_CHECKPOINTS], "readonly", async (tx) => {
      const projectsStore = tx.objectStore(STORE_PROJECTS);
      const checkpointsStore = tx.objectStore(STORE_CHECKPOINTS);
      const checkpointsIndex = checkpointsStore.index(INDEX_CHECKPOINTS_PROJECT_ID);

      const projectRecord = await requestToPromise<unknown>(projectsStore.get(projectId));
      const checkpoints = await requestToPromise<StoredCheckpointRecord[]>(
        checkpointsIndex.getAll(projectId)
      );
      return storageOk({ projectRecord, checkpoints });
    });

    if (!txRes.ok) {
      return txRes;
    }

    const discardedCorruptedRevisions: number[] = [];
    const { projectRecord, checkpoints } = txRes.value;

    if (isValidStoredProjectRecord(projectRecord)) {
      const loaded = this.recordToLoadedProject(projectRecord);
      if (loaded.ok) {
        return storageOk({
          project: loaded.value,
          recoveredFromCheckpoint: false,
          discardedCorruptedRevisions,
        });
      }
      discardedCorruptedRevisions.push(projectRecord.storageRevision);
    }

    const sorted = [...checkpoints].sort((a, b) => b.storageRevision - a.storageRevision);
    for (const cp of sorted) {
      if (
        !cp ||
        typeof cp.documentJson !== "string" ||
        typeof cp.storageRevision !== "number"
      ) {
        continue;
      }
      const decoded = deserializeAndValidateDocument(cp.documentJson, projectId);
      if (decoded.ok) {
        return storageOk({
          project: {
            projectId,
            documentId: decoded.value.document.manifest.document_id.value,
            title: decoded.value.document.manifest.title,
            document: decoded.value.document,
            revision: cp.storageRevision,
            documentRevision: decoded.value.document.manifest.revision,
            writerTabId: cp.writerTabId,
            createdAt: cp.createdAt,
            updatedAt: cp.createdAt,
            migrated: decoded.value.migrated,
            migrationBackup: decoded.value.backup,
          },
          recoveredFromCheckpoint: true,
          discardedCorruptedRevisions,
        });
      }
      discardedCorruptedRevisions.push(cp.storageRevision);
    }

    return storageErr(
      discardedCorruptedRevisions.length > 0 ? "CORRUPTED_DATA" : "NOT_FOUND",
      discardedCorruptedRevisions.length > 0
        ? `No valid checkpoint could be recovered for project "${projectId}"`
        : `No checkpoints found for project "${projectId}"`,
      { projectId, discardedCorruptedRevisions }
    );
  }

  async exportBackup(input: ExportBackupInput): Promise<StorageResult<ExportBackupResult>> {
    if (!isValidId(input.projectId)) {
      return storageErr("VALIDATION", `Invalid projectId "${input.projectId}"`);
    }

    // Best-effort read of ONLY the requested single project's committed record.
    // Never copies other projects, localStorage, sessionStorage, or unrelated stores.
    let committedFallback: RecoveryCommittedFallback | null = null;
    if (this.idbFactory) {
      const committedRes = await this.open(input.projectId);
      if (committedRes.ok) {
        const serializedFallback = validateAndSerializeDocument(
          committedRes.value.document,
          input.projectId
        );
        if (serializedFallback.ok) {
          committedFallback = {
            storageRevision: committedRes.value.revision,
            documentRevision: committedRes.value.documentRevision,
            updatedAt: committedRes.value.updatedAt,
            documentJson: serializedFallback.value.json,
          };
        }
      } else if (committedRes.error.code === "CORRUPTED_DATA") {
        const recovered = await this.recover(input.projectId);
        if (recovered.ok) {
          const serializedRecovered = validateAndSerializeDocument(
            recovered.value.project.document,
            input.projectId
          );
          if (serializedRecovered.ok) {
            committedFallback = {
              storageRevision: recovered.value.project.revision,
              documentRevision: recovered.value.project.documentRevision,
              updatedAt: recovered.value.project.updatedAt,
              documentJson: serializedRecovered.value.json,
            };
          }
        }
      }
    }

    if (input.unsavedDocument) {
      return buildRecoveryBundle({
        projectId: input.projectId,
        activeDocument: input.unsavedDocument,
        source: "unsaved",
        baseRevision:
          input.baseRevision !== undefined
            ? input.baseRevision
            : (committedFallback?.storageRevision ?? null),
        reason: input.reason,
        committedFallback,
        exportedAt: this.now().toISOString(),
      });
    }

    if (committedFallback) {
      const decoded = deserializeAndValidateDocument(
        committedFallback.documentJson,
        input.projectId
      );
      if (!decoded.ok) {
        return decoded;
      }
      return buildRecoveryBundle({
        projectId: input.projectId,
        activeDocument: decoded.value.document,
        source: "committed",
        baseRevision: committedFallback.storageRevision,
        reason: input.reason,
        committedFallback: null,
        exportedAt: this.now().toISOString(),
      });
    }

    return storageErr(
      "NOT_FOUND",
      `No unsaved snapshot or committed checkpoint available to export for project "${input.projectId}"`,
      { projectId: input.projectId }
    );
  }

  async importRecovery(input: ImportRecoveryInput): Promise<StorageResult<LoadedProject>> {
    const parsed = parseRecoveryBundle(input.bundleOrJson);
    if (!parsed.ok) {
      return parsed;
    }

    const mode = input.mode ?? (input.newProjectId ? "save_as_new" : "restore_existing");
    const doc = structuredClone(parsed.value.activeDocument);

    if (mode === "save_as_new") {
      try {
        if (input.newProjectId) {
          doc.manifest.project_id = parseId(input.newProjectId);
        }
        if (input.newDocumentId) {
          doc.manifest.document_id = parseId(input.newDocumentId);
        }
      } catch (cause) {
        return storageErr(
          "VALIDATION",
          cause instanceof Error ? cause.message : "Invalid replacement id",
          undefined,
          cause
        );
      }
      if (input.newTitle !== undefined) {
        const trimmed = input.newTitle.trim();
        if (trimmed.length === 0) {
          return storageErr("VALIDATION", "newTitle cannot be empty");
        }
        doc.manifest.title = trimmed;
      }
      const nowIso = this.now().toISOString();
      doc.manifest.updated_at = nowIso;
      const valid = validateStrict(doc);
      if (!valid.ok) {
        return storageErr("VALIDATION", valid.error.message, valid.error.details, valid.error);
      }

      const commitRes = await this.commit({
        projectId: valid.value.manifest.project_id.value,
        expectedRevision: null,
        document: valid.value,
      });
      if (!commitRes.ok) {
        return commitRes;
      }
      return storageOk({
        projectId: valid.value.manifest.project_id.value,
        documentId: valid.value.manifest.document_id.value,
        title: valid.value.manifest.title,
        document: valid.value,
        revision: commitRes.value.revision,
        documentRevision: valid.value.manifest.revision,
        writerTabId: commitRes.value.writerTabId,
        createdAt: valid.value.manifest.created_at,
        updatedAt: commitRes.value.updatedAt,
        migrated: parsed.value.migrated,
        migrationBackup: parsed.value.migrationBackup,
      });
    }

    const targetProjectId = parsed.value.bundle.projectId;
    if (input.newTitle !== undefined) {
      const trimmed = input.newTitle.trim();
      if (trimmed.length === 0) {
        return storageErr("VALIDATION", "newTitle cannot be empty");
      }
      doc.manifest.title = trimmed;
    }
    doc.manifest.updated_at = this.now().toISOString();

    const currentRev = await this.readRevision(targetProjectId);
    if (!currentRev.ok) {
      return currentRev;
    }

    const expectedRevision =
      input.expectedRevision !== undefined
        ? input.expectedRevision
        : currentRev.value
          ? currentRev.value.revision
          : null;

    const commitRes = await this.commit({
      projectId: targetProjectId,
      expectedRevision,
      document: doc,
    });
    if (!commitRes.ok) {
      return commitRes;
    }

    return storageOk({
      projectId: targetProjectId,
      documentId: doc.manifest.document_id.value,
      title: doc.manifest.title,
      document: doc,
      revision: commitRes.value.revision,
      documentRevision: doc.manifest.revision,
      writerTabId: commitRes.value.writerTabId,
      createdAt: doc.manifest.created_at,
      updatedAt: commitRes.value.updatedAt,
      migrated: parsed.value.migrated,
      migrationBackup: parsed.value.migrationBackup,
    });
  }
}

export function createCheckpointRepository(
  options?: IndexedDbRepositoryOptions
): IndexedDbCheckpointRepository {
  return new IndexedDbCheckpointRepository(options);
}
