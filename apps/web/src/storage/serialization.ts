import {
  FORMAT_VERSION,
  MAX_DOCUMENT_BYTES,
  createId,
  migrateWithBackup,
  parseDocumentJson,
  parseId,
  toJson,
  validateStrict,
  type Document,
} from "@layouthero/core";
import {
  RECOVERY_BUNDLE_TYPE,
  RECOVERY_BUNDLE_VERSION,
  StorageError,
  type CreateProjectInput,
  type RecoveryBundleV1,
  type RecoveryCommittedFallback,
  type StorageResult,
} from "./types.ts";

// A bundle can hold two documents as JSON strings. Escaping their quotes and
// backslashes can double the encoded size. The envelope has its own allowance.
export const MAX_RECOVERY_BUNDLE_BYTES = MAX_DOCUMENT_BYTES * 4 + 4096;

const FORBIDDEN_SECRET_KEYS = new Set<string>([
  "apikey",
  "api_key",
  "secret",
  "clientsecret",
  "client_secret",
  "password",
  "privatekey",
  "private_key",
  "accesstoken",
  "access_token",
  "refreshtoken",
  "refresh_token",
  "authorization",
  "bearer",
  "credential",
  "credentials",
  "localstorage",
  "sessionstorage",
  "cookies",
]);

const SECRET_PREFIX_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{12,}\b/,
  /\bAIza[0-9A-Za-z_-]{20,}\b/,
  /\bghp_[0-9A-Za-z]{20,}\b/,
  /\bBearer\s+[A-Za-z0-9._-]{16,}\b/i,
];

export function storageOk<T>(value: T): StorageResult<T> {
  return { ok: true, value };
}

export function storageErr<T>(
  code: StorageError["code"],
  message: string,
  details?: unknown,
  causeError?: unknown
): StorageResult<T> {
  return { ok: false, error: new StorageError(code, message, details, causeError) };
}

export function utf8ByteLength(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

export function generateTabId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `tab-${crypto.randomUUID()}`;
  }
  return `tab-${createId().value}`;
}

export function assertNoSecretLeakage(
  value: unknown,
  context: string,
  visited = new Set<unknown>()
): StorageError | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === "string") {
    for (const pattern of SECRET_PREFIX_PATTERNS) {
      if (pattern.test(value)) {
        return new StorageError(
          "SECURITY_VIOLATION",
          `Refused ${context}: detected credential-like token string`,
          { context }
        );
      }
    }
    return null;
  }
  if (typeof value !== "object") {
    return null;
  }
  if (visited.has(value)) {
    return null;
  }
  visited.add(value);

  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const err = assertNoSecretLeakage(value[i], `${context}[${i}]`, visited);
      if (err) return err;
    }
    return null;
  }

  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (FORBIDDEN_SECRET_KEYS.has(key.toLowerCase())) {
      return new StorageError(
        "SECURITY_VIOLATION",
        `Refused ${context}: forbidden credential or store key "${key}"`,
        { context, key }
      );
    }
    const err = assertNoSecretLeakage(entry, `${context}.${key}`, visited);
    if (err) return err;
  }
  return null;
}

export function createBlankDocument(
  input: CreateProjectInput,
  now: Date = new Date()
): StorageResult<Document> {
  const trimmedTitle = input.title.trim();
  if (trimmedTitle.length === 0) {
    return storageErr("VALIDATION", "Project title cannot be empty");
  }

  let projectId;
  let documentId;
  try {
    projectId = input.projectId ? parseId(input.projectId) : createId();
    documentId = input.documentId ? parseId(input.documentId) : createId();
  } catch (cause) {
    return storageErr(
      "VALIDATION",
      cause instanceof Error ? cause.message : "Invalid project or document id",
      undefined,
      cause
    );
  }

  if (projectId.value === documentId.value) {
    return storageErr("VALIDATION", "projectId and documentId must be distinct");
  }

  if (input.initialDocument) {
    const cloned = structuredClone(input.initialDocument);
    cloned.manifest.title = trimmedTitle;
    cloned.manifest.project_id = projectId;
    if (input.documentId) {
      cloned.manifest.document_id = documentId;
    }
    const valid = validateStrict(cloned);
    if (!valid.ok) {
      return storageErr("VALIDATION", valid.error.message, valid.error.details, valid.error);
    }
    return storageOk(valid.value);
  }

  let pageId = createId();
  while (pageId.value === projectId.value || pageId.value === documentId.value) {
    pageId = createId();
  }
  const iso = now.toISOString();
  const pageName = input.pageName?.trim() || "Page 1";

  const doc: Document = {
    manifest: {
      format_version: FORMAT_VERSION,
      document_id: documentId,
      project_id: projectId,
      title: trimmedTitle,
      created_at: iso,
      updated_at: iso,
      pages: [
        {
          id: pageId,
          name: pageName,
          nodes: [],
          ordered_root_ids: [],
        },
      ],
      active_branch: null,
      revision: 1,
    },
    tokens: [],
    components: [],
  };

  const valid = validateStrict(doc);
  if (!valid.ok) {
    return storageErr("VALIDATION", valid.error.message, valid.error.details, valid.error);
  }
  return storageOk(valid.value);
}

export function validateAndSerializeDocument(
  document: Document,
  expectedProjectId?: string
): StorageResult<{ document: Document; json: string; byteLength: number }> {
  const secretErr = assertNoSecretLeakage(document, "document");
  if (secretErr) {
    return { ok: false, error: secretErr };
  }

  const validation = validateStrict(document);
  if (!validation.ok) {
    return storageErr(
      "VALIDATION",
      `Document failed strict validation: ${validation.error.message}`,
      { validationCode: validation.error.code, ...(validation.error.details as object | undefined) },
      validation.error
    );
  }

  if (expectedProjectId !== undefined && validation.value.manifest.project_id.value !== expectedProjectId) {
    return storageErr(
      "VALIDATION",
      `Document project_id "${validation.value.manifest.project_id.value}" does not match expected "${expectedProjectId}"`,
      {
        expectedProjectId,
        actualProjectId: validation.value.manifest.project_id.value,
      }
    );
  }

  const json = toJson(validation.value);
  const byteLength = utf8ByteLength(json);
  if (byteLength > MAX_DOCUMENT_BYTES) {
    return storageErr(
      "VALIDATION",
      `Serialized document exceeds MAX_DOCUMENT_BYTES (${byteLength} > ${MAX_DOCUMENT_BYTES})`,
      { byteLength, maxBytes: MAX_DOCUMENT_BYTES }
    );
  }

  return storageOk({
    document: validation.value,
    json,
    byteLength,
  });
}

export function deserializeAndValidateDocument(
  jsonText: string,
  expectedProjectId?: string
): StorageResult<{ document: Document; migrated: boolean; backup: string | null }> {
  if (typeof jsonText !== "string" || jsonText.length === 0) {
    return storageErr("CORRUPTED_DATA", "Stored document payload is empty or not a string");
  }

  const direct = parseDocumentJson(jsonText);
  if (direct.ok) {
    if (expectedProjectId !== undefined && direct.value.manifest.project_id.value !== expectedProjectId) {
      return storageErr(
        "CORRUPTED_DATA",
        `Stored document project_id "${direct.value.manifest.project_id.value}" mismatches record "${expectedProjectId}"`,
        {
          expectedProjectId,
          actualProjectId: direct.value.manifest.project_id.value,
        }
      );
    }
    return storageOk({
      document: direct.value,
      migrated: false,
      backup: null,
    });
  }

  if (direct.error.code === "UNSUPPORTED_VERSION") {
    const migrated = migrateWithBackup(jsonText);
    if (migrated.ok) {
      if (
        expectedProjectId !== undefined &&
        migrated.value.document.manifest.project_id.value !== expectedProjectId
      ) {
        return storageErr(
          "CORRUPTED_DATA",
          `Migrated document project_id "${migrated.value.document.manifest.project_id.value}" mismatches record "${expectedProjectId}"`
        );
      }
      return storageOk({
        document: migrated.value.document,
        migrated: migrated.value.migrated,
        backup: migrated.value.backup,
      });
    }
    return storageErr(
      "CORRUPTED_DATA",
      `Stored document migration failed: ${migrated.error.message}`,
      { validationCode: migrated.error.code },
      migrated.error
    );
  }

  return storageErr(
    "CORRUPTED_DATA",
    `Stored document failed strict @layouthero/core validation: ${direct.error.message}`,
    { validationCode: direct.error.code, ...(direct.error.details as object | undefined) },
    direct.error
  );
}

export function buildRecoveryBundle(params: {
  projectId: string;
  activeDocument: Document;
  source: "unsaved" | "committed";
  baseRevision: number | null;
  reason?: string;
  committedFallback: RecoveryCommittedFallback | null;
  exportedAt: string;
}): StorageResult<{ bundle: RecoveryBundleV1; json: string; byteLength: number }> {
  if (params.reason !== undefined) {
    const reasonSecretErr = assertNoSecretLeakage(params.reason, "recovery.reason");
    if (reasonSecretErr) {
      return { ok: false, error: reasonSecretErr };
    }
  }

  const activeValidated = validateAndSerializeDocument(params.activeDocument, params.projectId);
  if (!activeValidated.ok) {
    return activeValidated;
  }

  if (params.committedFallback) {
    const fallbackValid = deserializeAndValidateDocument(
      params.committedFallback.documentJson,
      params.projectId
    );
    if (!fallbackValid.ok) {
      return fallbackValid;
    }
  }

  const bundle: RecoveryBundleV1 = {
    bundleType: RECOVERY_BUNDLE_TYPE,
    bundleVersion: RECOVERY_BUNDLE_VERSION,
    exportedAt: params.exportedAt,
    projectId: params.projectId,
    documentId: activeValidated.value.document.manifest.document_id.value,
    reason: params.reason ?? null,
    baseRevision: params.baseRevision,
    activeSnapshot: {
      source: params.source,
      documentJson: activeValidated.value.json,
      documentRevision: activeValidated.value.document.manifest.revision,
    },
    committedFallback: params.committedFallback,
  };

  const json = JSON.stringify(bundle);
  const byteLength = utf8ByteLength(json);
  if (byteLength > MAX_RECOVERY_BUNDLE_BYTES) {
    return storageErr("VALIDATION", "Recovery bundle exceeds maximum allowed size");
  }

  return storageOk({
    bundle,
    json,
    byteLength,
  });
}

export function parseRecoveryBundle(
  bundleOrJson: RecoveryBundleV1 | string
): StorageResult<{
  bundle: RecoveryBundleV1;
  activeDocument: Document;
  migrated: boolean;
  migrationBackup: string | null;
  committedFallbackDocument: Document | null;
}> {
  let raw: unknown;
  if (typeof bundleOrJson === "string") {
    if (utf8ByteLength(bundleOrJson) > MAX_RECOVERY_BUNDLE_BYTES) {
      return storageErr("VALIDATION", "Recovery bundle exceeds maximum allowed size");
    }
    try {
      raw = JSON.parse(bundleOrJson);
    } catch (cause) {
      return storageErr(
        "VALIDATION",
        `Malformed recovery bundle JSON: ${cause instanceof Error ? cause.message : String(cause)}`,
        undefined,
        cause
      );
    }
  } else {
    raw = bundleOrJson;
  }

  const secretErr = assertNoSecretLeakage(raw, "recoveryBundle");
  if (secretErr) {
    return { ok: false, error: secretErr };
  }

  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return storageErr("VALIDATION", "Recovery bundle must be a JSON object");
  }

  const obj = raw as Record<string, unknown>;
  if (obj.bundleType !== RECOVERY_BUNDLE_TYPE) {
    return storageErr("VALIDATION", `Invalid recovery bundleType: "${String(obj.bundleType)}"`);
  }
  if (obj.bundleVersion !== RECOVERY_BUNDLE_VERSION) {
    return storageErr(
      "VALIDATION",
      `Unsupported recovery bundleVersion: "${String(obj.bundleVersion)}"`
    );
  }
  if (typeof obj.projectId !== "string" || obj.projectId.length === 0) {
    return storageErr("VALIDATION", "Recovery bundle missing valid projectId");
  }
  if (typeof obj.documentId !== "string" || obj.documentId.length === 0) {
    return storageErr("VALIDATION", "Recovery bundle missing valid documentId");
  }
  if (typeof obj.exportedAt !== "string" || obj.exportedAt.length === 0) {
    return storageErr("VALIDATION", "Recovery bundle missing exportedAt");
  }

  const active = obj.activeSnapshot as Record<string, unknown> | undefined;
  if (
    !active ||
    typeof active !== "object" ||
    (active.source !== "unsaved" && active.source !== "committed") ||
    typeof active.documentJson !== "string"
  ) {
    return storageErr("VALIDATION", "Recovery bundle missing valid activeSnapshot");
  }

  const decodedActive = deserializeAndValidateDocument(active.documentJson, obj.projectId);
  if (!decodedActive.ok) {
    return decodedActive;
  }

  const activeSecret = assertNoSecretLeakage(decodedActive.value.document, "activeSnapshot.document");
  if (activeSecret) return { ok: false, error: activeSecret };

  let committedFallbackDocument: Document | null = null;
  if (obj.committedFallback !== null && obj.committedFallback !== undefined) {
    const fallback = obj.committedFallback as Record<string, unknown>;
    if (typeof fallback !== "object" || typeof fallback.documentJson !== "string") {
      return storageErr("VALIDATION", "Recovery bundle has invalid committedFallback");
    }
    const decodedFallback = deserializeAndValidateDocument(fallback.documentJson, obj.projectId);
    if (!decodedFallback.ok) {
      return decodedFallback;
    }
    const fallbackSecret = assertNoSecretLeakage(decodedFallback.value.document, "committedFallback.document");
    if (fallbackSecret) return { ok: false, error: fallbackSecret };

    committedFallbackDocument = decodedFallback.value.document;
  }

  return storageOk({
    bundle: obj as unknown as RecoveryBundleV1,
    activeDocument: decodedActive.value.document,
    migrated: decodedActive.value.migrated,
    migrationBackup: decodedActive.value.backup,
    committedFallbackDocument,
  });
}
