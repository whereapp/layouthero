// C7-03 / M9-01 — scoped Extension SDK, permission revocation, untrusted plugin boundary.
// The sample extension runs in-process behind a message/API boundary; this is a
// contract-level sandbox, not an OS-level process sandbox (documented as a limit).
import {
  DocumentStore,
  createOwnerActor,
  operationsDigest,
  type Actor,
  type Document,
  type Operation,
} from "@layouthero/core";
import { scanUntrustedInput } from "@layouthero/permissions";
import {
  signPackage,
  verifyPackage,
  type SignedPackage,
  type VerifyResult,
} from "./release";

export const EXTENSION_SCHEMA = "layouthero-extension-v1";
export const EXTENSION_API_VERSION = "1.0.0";
export const EXTENSION_PERMISSIONS = [
  "project:read",
  "project:propose",
  "ui:panel",
  "command:register",
] as const;
export type ExtensionPermission = (typeof EXTENSION_PERMISSIONS)[number];

export interface Semver {
  major: number;
  minor: number;
  patch: number;
}

export function parseSemver(value: string): Semver | null {
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

export function compareSemver(a: Semver, b: Semver): number {
  if (a.major !== b.major) return a.major < b.major ? -1 : 1;
  if (a.minor !== b.minor) return a.minor < b.minor ? -1 : 1;
  if (a.patch !== b.patch) return a.patch < b.patch ? -1 : 1;
  return 0;
}

export function satisfiesHostRange(hostVersion: string, range: string): { ok: boolean; reason?: string } {
  const host = parseSemver(hostVersion);
  if (!host) return { ok: false, reason: `invalid host version '${hostVersion}'` };
  const trimmed = range.trim();
  if (trimmed === "*") return { ok: true };
  if (trimmed.startsWith("^")) {
    const required = parseSemver(trimmed.slice(1));
    if (!required) return { ok: false, reason: `invalid caret range '${range}'` };
    if (compareSemver(host, required) < 0) return { ok: false, reason: `host ${hostVersion} is below ${trimmed}` };
    if (required.major === 0) {
      return host.major === 0 && host.minor === required.minor
        ? { ok: true }
        : { ok: false, reason: `host ${hostVersion} does not satisfy ${trimmed}` };
    }
    return host.major === required.major
      ? { ok: true }
      : { ok: false, reason: `host ${hostVersion} has a different major than ${trimmed}` };
  }
  if (trimmed.startsWith(">=")) {
    const required = parseSemver(trimmed.slice(2));
    if (!required) return { ok: false, reason: `invalid minimum range '${range}'` };
    return compareSemver(host, required) >= 0
      ? { ok: true }
      : { ok: false, reason: `host ${hostVersion} is below ${trimmed}` };
  }
  const exact = parseSemver(trimmed);
  if (!exact) return { ok: false, reason: `invalid host range '${range}'` };
  return compareSemver(host, exact) === 0
    ? { ok: true }
    : { ok: false, reason: `host ${hostVersion} does not equal ${trimmed}` };
}

export interface ExtensionManifest {
  schema: typeof EXTENSION_SCHEMA;
  id: string;
  name: string;
  version: string;
  apiVersion: string;
  hostRange: string;
  permissions: ExtensionPermission[];
}

export interface ManifestDiagnostic {
  code: string;
  message: string;
}

export type ManifestValidation =
  | { ok: true; manifest: ExtensionManifest; diagnostics: [] }
  | { ok: false; manifest: null; diagnostics: ManifestDiagnostic[] };

export function validateExtensionManifest(raw: unknown): ManifestValidation {
  const diagnostics: ManifestDiagnostic[] = [];
  if (!raw || typeof raw !== "object") {
    return { ok: false, manifest: null, diagnostics: [{ code: "INVALID_TYPE", message: "manifest must be an object" }] };
  }
  const value = raw as Record<string, unknown>;
  if (value.schema !== EXTENSION_SCHEMA) {
    diagnostics.push({ code: "UNKNOWN_SCHEMA", message: `schema must be '${EXTENSION_SCHEMA}'` });
  }
  if (typeof value.id !== "string" || !/^[a-z0-9][a-z0-9._-]{2,63}$/.test(value.id)) {
    diagnostics.push({ code: "INVALID_ID", message: "id must match [a-z0-9][a-z0-9._-]{2,63}" });
  }
  if (typeof value.name !== "string" || value.name.trim().length === 0 || value.name.length > 80) {
    diagnostics.push({ code: "INVALID_NAME", message: "name must be 1-80 characters" });
  }
  if (typeof value.version !== "string" || parseSemver(value.version) === null) {
    diagnostics.push({ code: "INVALID_VERSION", message: "version must be semver x.y.z" });
  }
  if (typeof value.apiVersion !== "string" || parseSemver(value.apiVersion) === null) {
    diagnostics.push({ code: "INVALID_API_VERSION", message: "apiVersion must be semver x.y.z" });
  }
  if (typeof value.hostRange !== "string" || !satisfiesHostRange(EXTENSION_API_VERSION, value.hostRange).ok) {
    diagnostics.push({
      code: "INVALID_HOST_RANGE",
      message: "hostRange must accept the reference host version 1.0.0 (e.g. ^1.0.0, >=1.0.0, *)",
    });
  }
  const permissions: ExtensionPermission[] = [];
  if (!Array.isArray(value.permissions)) {
    diagnostics.push({ code: "INVALID_PERMISSIONS", message: "permissions must be an array" });
  } else {
    for (const item of value.permissions) {
      if (typeof item !== "string" || !(EXTENSION_PERMISSIONS as readonly string[]).includes(item)) {
        diagnostics.push({ code: "UNKNOWN_PERMISSION", message: `unknown permission '${String(item)}'` });
      } else if (permissions.includes(item as ExtensionPermission)) {
        diagnostics.push({ code: "DUPLICATE_PERMISSION", message: `duplicate permission '${item}'` });
      } else {
        permissions.push(item as ExtensionPermission);
      }
    }
  }
  if (diagnostics.length > 0) return { ok: false, manifest: null, diagnostics };
  return {
    ok: true,
    manifest: {
      schema: EXTENSION_SCHEMA,
      id: value.id as string,
      name: value.name as string,
      version: value.version as string,
      apiVersion: value.apiVersion as string,
      hostRange: value.hostRange as string,
      permissions,
    },
    diagnostics: [],
  };
}

export type ApiNegotiationCode =
  | "OK"
  | "INVALID_MANIFEST"
  | "INVALID_HOST_VERSION"
  | "HOST_RANGE_MISMATCH"
  | "MAJOR_VERSION_UNSUPPORTED"
  | "REQUIRES_NEWER_API";

export type ApiNegotiation =
  | { ok: true; code: "OK"; status: "exact" | "compatible"; apiVersion: string; hostVersion: string }
  | { ok: false; code: Exclude<ApiNegotiationCode, "OK">; reason: string };

export function negotiateExtensionApi(manifest: ExtensionManifest, hostVersion: string): ApiNegotiation {
  const host = parseSemver(hostVersion);
  if (!host) return { ok: false, code: "INVALID_HOST_VERSION", reason: `invalid host version '${hostVersion}'` };
  const api = parseSemver(manifest.apiVersion);
  if (!api) return { ok: false, code: "INVALID_MANIFEST", reason: `invalid apiVersion '${manifest.apiVersion}'` };
  const range = satisfiesHostRange(hostVersion, manifest.hostRange);
  if (!range.ok) return { ok: false, code: "HOST_RANGE_MISMATCH", reason: range.reason ?? "hostRange mismatch" };
  if (api.major !== host.major) {
    return {
      ok: false,
      code: "MAJOR_VERSION_UNSUPPORTED",
      reason: `extension API ${manifest.apiVersion} is not compatible with host ${hostVersion}`,
    };
  }
  if (compareSemver(api, host) > 0) {
    return {
      ok: false,
      code: "REQUIRES_NEWER_API",
      reason: `extension requires API ${manifest.apiVersion}, host provides ${hostVersion}`,
    };
  }
  return {
    ok: true,
    code: "OK",
    status: compareSemver(api, host) === 0 ? "exact" : "compatible",
    apiVersion: manifest.apiVersion,
    hostVersion,
  };
}

export interface ExtensionAuditEntry {
  action: string;
  extensionId: string;
  result: "allowed" | "denied";
  detail: string;
}

export type PermissionResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; code: string; reason: string };

interface InstallRecord {
  manifest: ExtensionManifest;
  requested: ExtensionPermission[];
  granted: Set<ExtensionPermission>;
  audit: ExtensionAuditEntry[];
}

/** Per-project extension permission registry. Install requests permissions but never auto-grants. */
export class ExtensionPermissionRegistry {
  readonly projectId: string;
  private readonly records = new Map<string, InstallRecord>();

  constructor(projectId: string) {
    this.projectId = projectId;
  }

  install(manifest: ExtensionManifest): PermissionResult {
    if (this.records.has(manifest.id)) {
      return { ok: false, code: "ALREADY_INSTALLED", reason: `extension '${manifest.id}' is already installed` };
    }
    const record: InstallRecord = {
      manifest,
      requested: [...manifest.permissions],
      granted: new Set(),
      audit: [],
    };
    record.audit.push({
      action: "install",
      extensionId: manifest.id,
      result: "allowed",
      detail: `requested ${manifest.permissions.length} permission(s); none granted automatically`,
    });
    this.records.set(manifest.id, record);
    return { ok: true };
  }

  update(manifest: ExtensionManifest): PermissionResult<{
    addedRequested: ExtensionPermission[];
    removed: ExtensionPermission[];
    requiresConsent: boolean;
  }> {
    const record = this.records.get(manifest.id);
    if (!record) return { ok: false, code: "NOT_INSTALLED", reason: "extension is not installed" };
    const added = manifest.permissions.filter((permission) => !record.requested.includes(permission));
    const removed = record.requested.filter((permission) => !manifest.permissions.includes(permission));
    for (const permission of removed) record.granted.delete(permission);
    record.manifest = manifest;
    record.requested = [...manifest.permissions];
    record.audit.push({
      action: "update",
      extensionId: manifest.id,
      result: "allowed",
      detail: `added_requested=${added.join(",") || "none"}; removed=${removed.join(",") || "none"}`,
    });
    return { ok: true, addedRequested: added, removed, requiresConsent: added.length > 0 };
  }

  grant(extensionId: string, permission: ExtensionPermission, grantedBy: string): PermissionResult {
    const record = this.records.get(extensionId);
    if (!record) return { ok: false, code: "NOT_INSTALLED", reason: "extension is not installed" };
    if (!record.requested.includes(permission)) {
      record.audit.push({
        action: `grant:${permission}`,
        extensionId,
        result: "denied",
        detail: "permission was not requested",
      });
      return { ok: false, code: "NOT_REQUESTED", reason: `permission '${permission}' was not requested` };
    }
    record.granted.add(permission);
    record.audit.push({
      action: `grant:${permission}`,
      extensionId,
      result: "allowed",
      detail: `granted by ${grantedBy}`,
    });
    return { ok: true };
  }

  deny(extensionId: string, permission: ExtensionPermission, actorId: string): PermissionResult {
    const record = this.records.get(extensionId);
    if (!record) return { ok: false, code: "NOT_INSTALLED", reason: "extension is not installed" };
    record.granted.delete(permission);
    record.audit.push({
      action: `deny:${permission}`,
      extensionId,
      result: "denied",
      detail: `denied by ${actorId}`,
    });
    return { ok: true };
  }

  revoke(extensionId: string, permission: ExtensionPermission, reason?: string): PermissionResult {
    const record = this.records.get(extensionId);
    if (!record) return { ok: false, code: "NOT_INSTALLED", reason: "extension is not installed" };
    if (!record.granted.has(permission)) {
      return { ok: false, code: "NOT_GRANTED", reason: `permission '${permission}' is not granted` };
    }
    record.granted.delete(permission);
    record.audit.push({
      action: `revoke:${permission}`,
      extensionId,
      result: "allowed",
      detail: reason ?? "revoked",
    });
    return { ok: true };
  }

  revokeAll(extensionId: string, reason?: string): PermissionResult<{ revoked: ExtensionPermission[] }> {
    const record = this.records.get(extensionId);
    if (!record) return { ok: false, code: "NOT_INSTALLED", reason: "extension is not installed" };
    const revoked = Array.from(record.granted);
    record.granted.clear();
    record.audit.push({
      action: "revoke_all",
      extensionId,
      result: "allowed",
      detail: `${reason ?? "revoked"}: ${revoked.join(",") || "none"}`,
    });
    return { ok: true, revoked };
  }

  can(extensionId: string, permission: ExtensionPermission): boolean {
    return this.records.get(extensionId)?.granted.has(permission) ?? false;
  }

  requested(extensionId: string): ExtensionPermission[] {
    return [...(this.records.get(extensionId)?.requested ?? [])];
  }

  granted(extensionId: string): ExtensionPermission[] {
    return Array.from(this.records.get(extensionId)?.granted ?? []);
  }

  manifest(extensionId: string): ExtensionManifest | null {
    return this.records.get(extensionId)?.manifest ?? null;
  }

  auditLog(extensionId: string): ExtensionAuditEntry[] {
    return [...(this.records.get(extensionId)?.audit ?? [])];
  }

  uninstall(extensionId: string): PermissionResult {
    if (!this.records.has(extensionId)) {
      return { ok: false, code: "NOT_INSTALLED", reason: "extension is not installed" };
    }
    this.records.delete(extensionId);
    return { ok: true };
  }
}

// --- Signed extension packages ---------------------------------------------

export interface ExtensionPackage {
  manifest: ExtensionManifest;
  code: string;
  signed: SignedPackage;
}

export type ExtensionPackageVerifyFailureCode =
  | "MALFORMED_PACKAGE"
  | "MANIFEST_MISMATCH"
  | "CODE_MISMATCH";

export type ExtensionPackageVerifyResult =
  | { ok: true; manifest: ExtensionManifest; code: string }
  | {
      ok: false;
      code: ExtensionPackageVerifyFailureCode | "MALFORMED" | "KEY_MISMATCH" | "DIGEST_MISMATCH" | "SIGNATURE_INVALID";
      reason: string;
    };

export function createSignedExtensionPackage(
  manifest: ExtensionManifest,
  code: string,
  privateKeyPem: string,
  keyId: string,
): ExtensionPackage {
  const signed = signPackage(JSON.stringify({ manifest, code }), privateKeyPem, keyId);
  return { manifest, code, signed };
}

export function verifyExtensionPackage(
  pkg: ExtensionPackage,
  publicKeyPem: string,
  expectedKeyId: string,
): ExtensionPackageVerifyResult {
  if (!pkg || typeof pkg.code !== "string" || !pkg.manifest || !pkg.signed) {
    return { ok: false, code: "MALFORMED_PACKAGE", reason: "extension package fields are incomplete" };
  }
  const verified: VerifyResult = verifyPackage(pkg.signed, publicKeyPem, expectedKeyId);
  if (!verified.ok) return verified;
  let payload: { manifest?: unknown; code?: unknown };
  try {
    payload = JSON.parse(pkg.signed.payload) as { manifest?: unknown; code?: unknown };
  } catch {
    return { ok: false, code: "MALFORMED_PACKAGE", reason: "signed payload is not valid JSON" };
  }
  if (typeof payload.code !== "string" || payload.code !== pkg.code) {
    return { ok: false, code: "CODE_MISMATCH", reason: "package code differs from the signed payload" };
  }
  if (JSON.stringify(payload.manifest) !== JSON.stringify(pkg.manifest)) {
    return { ok: false, code: "MANIFEST_MISMATCH", reason: "package manifest differs from the signed payload" };
  }
  const manifestCheck = validateExtensionManifest(pkg.manifest);
  if (!manifestCheck.ok) {
    return {
      ok: false,
      code: "MALFORMED_PACKAGE",
      reason: manifestCheck.diagnostics.map((diagnostic) => diagnostic.message).join("; "),
    };
  }
  return { ok: true, manifest: manifestCheck.manifest, code: pkg.code };
}

// --- Untrusted message boundary --------------------------------------------

const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);
export const MAX_EXTENSION_MESSAGE_BYTES = 64 * 1024;

export interface SafeParseResult {
  ok: boolean;
  code?: "MESSAGE_NOT_STRING" | "MESSAGE_TOO_LARGE" | "MESSAGE_INVALID_JSON" | "FORBIDDEN_KEY";
  reason?: string;
  value?: unknown;
}

function findForbiddenKey(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findForbiddenKey(item);
      if (found) return found;
    }
    return null;
  }
  if (value && typeof value === "object") {
    for (const key of Object.keys(value as Record<string, unknown>)) {
      if (FORBIDDEN_KEYS.has(key)) return key;
      const found = findForbiddenKey((value as Record<string, unknown>)[key]);
      if (found) return found;
    }
  }
  return null;
}

/** Extension -> host messages must be bounded JSON strings; prototype keys are rejected. */
export function safeJsonParse(raw: unknown, maxBytes = MAX_EXTENSION_MESSAGE_BYTES): SafeParseResult {
  if (typeof raw !== "string") {
    return { ok: false, code: "MESSAGE_NOT_STRING", reason: "messages must be JSON strings" };
  }
  if (Buffer.byteLength(raw, "utf8") > maxBytes) {
    return { ok: false, code: "MESSAGE_TOO_LARGE", reason: `message exceeds ${maxBytes} bytes` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, code: "MESSAGE_INVALID_JSON", reason: "message is not valid JSON" };
  }
  const forbidden = findForbiddenKey(parsed);
  if (forbidden) {
    return { ok: false, code: "FORBIDDEN_KEY", reason: `forbidden key '${forbidden}'` };
  }
  return { ok: true, value: parsed };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export interface SanitizedExtensionOutput {
  ok: boolean;
  code?: "OUTPUT_NOT_SERIALIZABLE" | "OUTPUT_TOO_LARGE";
  json: string;
  escapedHtml: string;
  suspiciousPatterns: string[];
}

/** Extension output is always treated as data: JSON text plus escaped HTML, never instructions. */
export function sanitizeUntrustedOutput(value: unknown, maxBytes = 16 * 1024): SanitizedExtensionOutput {
  let json: string | undefined;
  try {
    json = JSON.stringify(value);
  } catch {
    json = undefined;
  }
  if (json === undefined) {
    return { ok: false, code: "OUTPUT_NOT_SERIALIZABLE", json: "", escapedHtml: "", suspiciousPatterns: [] };
  }
  if (Buffer.byteLength(json, "utf8") > maxBytes) {
    return { ok: false, code: "OUTPUT_TOO_LARGE", json: "", escapedHtml: "", suspiciousPatterns: [] };
  }
  const scan = scanUntrustedInput(json);
  return {
    ok: true,
    json,
    escapedHtml: escapeHtml(json),
    suspiciousPatterns: scan.patterns,
  };
}

// --- Extension host API and sandbox ----------------------------------------

export type SandboxResult<T extends object = Record<string, never>> =
  | ({ ok: true } & T)
  | { ok: false; code: string; reason: string };

export interface RegisteredCommandInput {
  id: string;
  title: string;
  run: (payload?: unknown) => unknown;
}

export interface RegisteredPanelInput {
  id: string;
  title: string;
}

export interface ProjectSummary {
  projectId: string;
  revision: number;
  title: string;
  nodes: Array<{ id: string; name: string; kind: string; x: number; y: number; width: number; height: number }>;
}

export interface ExtensionHostApi {
  readonly extensionId: string;
  registerCommand(input: RegisteredCommandInput): SandboxResult<{ commandId: string }>;
  addPanel(input: RegisteredPanelInput): SandboxResult<{ panelId: string }>;
  readProject(): SandboxResult<{ project: ProjectSummary }>;
  proposeOperations(
    operations: Operation[],
    summary: string,
  ): SandboxResult<{ proposalId: string; digest: string; expectedRevision: number }>;
}

export interface ExtensionActivate {
  (api: ExtensionHostApi): void;
}

export interface ExtensionProposal {
  id: string;
  extensionId: string;
  expectedRevision: number;
  operations: Operation[];
  digest: string;
  summary: string;
  status: "pending" | "approved" | "applied" | "rejected";
  approvedBy: string | null;
}

interface LoadedExtension {
  manifest: ExtensionManifest;
  activate: ExtensionActivate;
  commands: Map<string, RegisteredCommandInput>;
  panels: Map<string, RegisteredPanelInput>;
  proposals: Map<string, ExtensionProposal>;
}

export interface ExtensionLoadResult {
  ok: boolean;
  code?: string;
  reason?: string;
  extensionId?: string;
  commands?: string[];
  panels?: string[];
}

export interface ExtensionSandbox {
  load(manifest: ExtensionManifest, activate: ExtensionActivate): ExtensionLoadResult;
  invokeCommand(extensionId: string, commandId: string, payload?: unknown): SandboxResult<{ output: SanitizedExtensionOutput }>;
  panels(extensionId: string): RegisteredPanelInput[];
  commands(extensionId: string): RegisteredCommandInput[];
  proposals(): ExtensionProposal[];
  approveProposal(proposalId: string, approver: Actor): SandboxResult<{ proposalId: string }>;
  rejectProposal(proposalId: string, approver: Actor): SandboxResult<{ proposalId: string }>;
  applyProposal(proposalId: string): SandboxResult<{ revision: number }>;
  sendMessage(extensionId: string, raw: unknown): SandboxResult<{ value: unknown }>;
  /** Remove loaded extension state (used after uninstall/revocation); document is untouched. */
  unload(extensionId: string): SandboxResult<{ extensionId: string }>;
  documentSnapshot(): Document;
  revision(): number;
}

export function createExtensionSandbox(options: {
  projectId: string;
  document: Document;
  registry: ExtensionPermissionRegistry;
}): ExtensionSandbox {
  const store = new DocumentStore({ document: options.document });
  const owner = createOwnerActor("sandbox-owner");
  const loaded = new Map<string, LoadedExtension>();
  const proposals = new Map<string, ExtensionProposal>();
  let proposalCounter = 0;

  function permissionDenied<T extends object = Record<string, never>>(
    extensionId: string,
    permission: ExtensionPermission,
  ): SandboxResult<T> {
    return {
      ok: false,
      code: "PERMISSION_DENIED",
      reason: `extension '${extensionId}' lacks granted permission '${permission}'`,
    };
  }

  function projectSummary(): ProjectSummary {
    const document = store.getDocument();
    const nodes = document.manifest.pages.flatMap((page) =>
      page.nodes.map((node) => ({
        id: node.id.value,
        name: node.name,
        kind: node.kind,
        x: node.geometry.x,
        y: node.geometry.y,
        width: node.geometry.width,
        height: node.geometry.height,
      })),
    );
    return {
      projectId: options.projectId,
      revision: document.manifest.revision,
      title: document.manifest.title,
      nodes,
    };
  }

  function createApi(extensionId: string, state: LoadedExtension): ExtensionHostApi {
    return {
      extensionId,
      registerCommand(input) {
        if (!options.registry.can(extensionId, "command:register")) {
          return permissionDenied(extensionId, "command:register");
        }
        if (!input || typeof input.id !== "string" || typeof input.title !== "string" || typeof input.run !== "function") {
          return { ok: false, code: "INVALID_COMMAND", reason: "command needs id, title and run" };
        }
        state.commands.set(input.id, input);
        return { ok: true, commandId: input.id };
      },
      addPanel(input) {
        if (!options.registry.can(extensionId, "ui:panel")) {
          return permissionDenied(extensionId, "ui:panel");
        }
        if (!input || typeof input.id !== "string" || typeof input.title !== "string") {
          return { ok: false, code: "INVALID_PANEL", reason: "panel needs id and title" };
        }
        state.panels.set(input.id, { id: input.id, title: input.title });
        return { ok: true, panelId: input.id };
      },
      readProject() {
        if (!options.registry.can(extensionId, "project:read")) {
          return permissionDenied(extensionId, "project:read");
        }
        return { ok: true, project: projectSummary() };
      },
      proposeOperations(operations, summary) {
        if (!options.registry.can(extensionId, "project:propose")) {
          return permissionDenied(extensionId, "project:propose");
        }
        if (!Array.isArray(operations) || operations.length === 0) {
          return { ok: false, code: "INVALID_OPERATIONS", reason: "at least one operation is required" };
        }
        proposalCounter += 1;
        const proposal: ExtensionProposal = {
          id: `ext-proposal-${proposalCounter}`,
          extensionId,
          expectedRevision: store.getRevision(),
          operations: JSON.parse(JSON.stringify(operations)) as Operation[],
          digest: operationsDigest(operations),
          summary: typeof summary === "string" ? summary.slice(0, 200) : "",
          status: "pending",
          approvedBy: null,
        };
        state.proposals.set(proposal.id, proposal);
        proposals.set(proposal.id, proposal);
        return {
          ok: true,
          proposalId: proposal.id,
          digest: proposal.digest,
          expectedRevision: proposal.expectedRevision,
        };
      },
    };
  }

  const sandbox: ExtensionSandbox = {
    load(manifest, activate) {
      const validation = validateExtensionManifest(manifest);
      if (!validation.ok) {
        return {
          ok: false,
          code: "INVALID_MANIFEST",
          reason: validation.diagnostics.map((diagnostic) => `${diagnostic.code}: ${diagnostic.message}`).join("; "),
        };
      }
      if (!options.registry.manifest(manifest.id)) {
        return { ok: false, code: "NOT_INSTALLED", reason: "extension must be installed before load" };
      }
      const negotiation = negotiateExtensionApi(validation.manifest, EXTENSION_API_VERSION);
      if (!negotiation.ok) {
        return { ok: false, code: negotiation.code, reason: negotiation.reason };
      }
      const existing = loaded.get(manifest.id);
      const state: LoadedExtension = {
        manifest: validation.manifest,
        activate,
        commands: new Map(),
        panels: new Map(),
        proposals: existing?.proposals ?? new Map(),
      };
      loaded.set(manifest.id, state);
      try {
        activate(createApi(manifest.id, state));
      } catch (error) {
        loaded.delete(manifest.id);
        return {
          ok: false,
          code: "ACTIVATION_FAILED",
          reason: error instanceof Error ? error.message : String(error),
          extensionId: manifest.id,
        };
      }
      return {
        ok: true,
        extensionId: manifest.id,
        commands: Array.from(state.commands.keys()),
        panels: Array.from(state.panels.keys()),
      };
    },
    invokeCommand(extensionId, commandId, payload) {
      const state = loaded.get(extensionId);
      if (!state) return { ok: false, code: "NOT_LOADED", reason: "extension is not loaded" };
      if (!options.registry.can(extensionId, "command:register")) {
        return permissionDenied(extensionId, "command:register");
      }
      const command = state.commands.get(commandId);
      if (!command) return { ok: false, code: "COMMAND_NOT_FOUND", reason: `unknown command '${commandId}'` };
      try {
        const value = command.run(payload);
        return { ok: true, output: sanitizeUntrustedOutput(value) };
      } catch (error) {
        return {
          ok: false,
          code: "COMMAND_FAILED",
          reason: error instanceof Error ? error.message : String(error),
        };
      }
    },
    panels(extensionId) {
      if (!options.registry.can(extensionId, "ui:panel")) return [];
      return Array.from(loaded.get(extensionId)?.panels.values() ?? []);
    },
    commands(extensionId) {
      if (!options.registry.can(extensionId, "command:register")) return [];
      return Array.from(loaded.get(extensionId)?.commands.values() ?? []);
    },
    proposals: () => Array.from(proposals.values()),
    approveProposal(proposalId, approver) {
      const proposal = proposals.get(proposalId);
      if (!proposal) return { ok: false, code: "PROPOSAL_NOT_FOUND", reason: "proposal not found" };
      if (proposal.status !== "pending") {
        return { ok: false, code: "PROPOSAL_NOT_PENDING", reason: `proposal is ${proposal.status}` };
      }
      if (approver.kind !== "owner" && approver.kind !== "editor") {
        return { ok: false, code: "APPROVER_NOT_OWNER", reason: "only an owner or editor may approve" };
      }
      proposal.status = "approved";
      proposal.approvedBy = approver.id;
      return { ok: true, proposalId };
    },
    rejectProposal(proposalId, approver) {
      const proposal = proposals.get(proposalId);
      if (!proposal) return { ok: false, code: "PROPOSAL_NOT_FOUND", reason: "proposal not found" };
      if (proposal.status !== "pending") {
        return { ok: false, code: "PROPOSAL_NOT_PENDING", reason: `proposal is ${proposal.status}` };
      }
      if (approver.kind !== "owner" && approver.kind !== "editor") {
        return { ok: false, code: "APPROVER_NOT_OWNER", reason: "only an owner or editor may reject" };
      }
      proposal.status = "rejected";
      return { ok: true, proposalId };
    },
    applyProposal(proposalId) {
      const proposal = proposals.get(proposalId);
      if (!proposal) return { ok: false, code: "PROPOSAL_NOT_FOUND", reason: "proposal not found" };
      if (proposal.status === "pending") {
        return { ok: false, code: "APPROVAL_REQUIRED", reason: "explicit approval is required" };
      }
      if (proposal.status !== "approved") {
        return { ok: false, code: "PROPOSAL_NOT_APPROVED", reason: `proposal is ${proposal.status}` };
      }
      if (proposal.expectedRevision !== store.getRevision()) {
        proposal.status = "rejected";
        return {
          ok: false,
          code: "REVISION_CONFLICT",
          reason: `proposal base revision ${proposal.expectedRevision} is stale (current ${store.getRevision()})`,
        };
      }
      const result = store.applyBatch(
        { expected_revision: proposal.expectedRevision, operations: proposal.operations },
        owner,
      );
      if (!result.ok) {
        return { ok: false, code: result.error.code, reason: result.error.message };
      }
      proposal.status = "applied";
      return { ok: true, revision: store.getRevision() };
    },
    sendMessage(extensionId, raw) {
      if (!options.registry.manifest(extensionId)) {
        return { ok: false, code: "NOT_INSTALLED", reason: "extension is not installed" };
      }
      if (!loaded.has(extensionId)) return { ok: false, code: "NOT_LOADED", reason: "extension is not loaded" };
      const parsed = safeJsonParse(raw);
      if (!parsed.ok) return { ok: false, code: parsed.code ?? "INVALID_MESSAGE", reason: parsed.reason ?? "invalid" };
      return { ok: true, value: parsed.value };
    },
    unload(extensionId) {
      if (!loaded.has(extensionId)) {
        return { ok: false, code: "NOT_LOADED", reason: "extension is not loaded" };
      }
      loaded.delete(extensionId);
      return { ok: true, extensionId };
    },
    documentSnapshot: () => store.getDocument(),
    revision: () => store.getRevision(),
  };
  return sandbox;
}

// --- Sample extension -------------------------------------------------------

export const SAMPLE_EXTENSION_MANIFEST: ExtensionManifest = {
  schema: EXTENSION_SCHEMA,
  id: "layouthero.sample.panel",
  name: "Sample design panel",
  version: "1.0.0",
  apiVersion: "1.0.0",
  hostRange: "^1.0.0",
  permissions: ["project:read", "project:propose", "ui:panel", "command:register"],
};

export function createSampleExtension(): {
  manifest: ExtensionManifest;
  activate: ExtensionActivate;
} {
  return {
    manifest: SAMPLE_EXTENSION_MANIFEST,
    activate(api) {
      api.addPanel({ id: "sample.panel", title: "Sample design panel" });
      api.registerCommand({
        id: "sample.rename-first",
        title: "Sample: rename first node",
        run() {
          const project = api.readProject();
          if (!project.ok) return project;
          const first = project.project.nodes[0];
          if (!first) return { status: "no-nodes", summary: "Project has no nodes" };
          const proposal = api.proposeOperations(
            [{ kind: "UpdateNode", id: { value: first.id }, patch: { name: `${first.name} (sample)` } }],
            `Rename node '${first.name}'`,
          );
          if (!proposal.ok) return proposal;
          return {
            status: "proposal-created",
            proposalId: proposal.proposalId,
            summary: `Proposed rename of ${first.name}`,
          };
        },
      });
    },
  };
}
