// .lhproj archive pack/unpack — M2-02 / RS07.
// Portable archive: manifest.json + document.json + assets/<sha256>.
// Path traversal (.., absolute paths, symlink-like names) is rejected.
// SHA-256 integrity is verified before commit.
// The manifest carries the archive version, document/tokens/dependencies
// summaries and content-addressed assets so incomplete packages are rejected.

import type {
  AssetEntry,
  AssetManifest,
  ExportArchiveOptions,
  ImportArchive,
} from "./types";
import { LHPROJ_ARCHIVE_VERSION } from "./types";
import { sha256Hex } from "./hash";
import {
  ARCHIVE_LIMITS,
  ARCHIVE_PARSE_BUDGET_MS,
  budgetExceeded,
  normalizeEntryName,
  type ArchiveLimits,
  type ParserBudget,
} from "./parserLimits";

export interface ArchiveParseOptions {
  limits?: Partial<ArchiveLimits>;
  budget?: ParserBudget;
}

function resolveLimits(options?: ArchiveParseOptions): ArchiveLimits {
  return { ...ARCHIVE_LIMITS, ...options?.limits };
}

const MANIFEST_ENTRY = "manifest.json";
const DOCUMENT_ENTRY = "document.json";
const ASSETS_PREFIX = "assets/";

export interface ArchiveEntry {
  name: string;
  data: Uint8Array;
}

export interface ArchiveResult {
  ok: boolean;
  archive?: ImportArchive;
  entries?: ArchiveEntry[];
  bytes?: Uint8Array;
  errors: string[];
}

export interface ArchiveDecodeResult {
  ok: boolean;
  entries: ArchiveEntry[];
  errors: string[];
}

// Reject path traversal: .., absolute paths, symlink-like names.
function isUnsafeEntryName(name: string): boolean {
  if (name.startsWith("/")) return true;
  if (name.includes("..") || name.includes("\\") || name.includes("\0") || name.includes(":")) return true;
  if (name.startsWith("~")) return true;
  const parts = name.split("/");
  for (const part of parts) {
    if (part === ".." || part === "." || part === "") return true;
  }
  return false;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readIdValue(value: unknown): string {
  if (isPlainObject(value) && typeof value.value === "string") return value.value;
  return "";
}

function collectNodeDependencies(
  raw: unknown,
  dependencies: { assets: Set<string>; components: Set<string>; tokens: Set<string> },
): void {
  if (!isPlainObject(raw)) return;
  if (typeof raw.asset_ref === "string" && raw.asset_ref.length > 0) {
    dependencies.assets.add(raw.asset_ref);
  }
  const componentRef = readIdValue(raw.component_ref);
  if (componentRef) dependencies.components.add(componentRef);
  if (isPlainObject(raw.token_bindings)) {
    for (const value of Object.values(raw.token_bindings)) {
      const tokenRef = readIdValue(value);
      if (tokenRef) dependencies.tokens.add(tokenRef);
    }
  }
  if (Array.isArray(raw.children)) {
    for (const child of raw.children) collectNodeDependencies(child, dependencies);
  }
}

function readDocumentStructure(document: unknown): {
  formatVersion: number;
  documentId: string;
  projectId: string;
  title: string;
  revision: number;
  tokens: unknown[];
  dependencies: { assets: string[]; components: string[]; tokens: string[] };
} {
  const doc = isPlainObject(document) ? document : {};
  const manifest = isPlainObject(doc.manifest) ? doc.manifest : {};
  const tokens = Array.isArray(doc.tokens) ? doc.tokens : [];
  const dependencies = {
    assets: new Set<string>(),
    components: new Set<string>(),
    tokens: new Set<string>(),
  };

  for (const token of tokens) {
    if (!isPlainObject(token)) continue;
    const tokenId = readIdValue(token.id);
    if (tokenId) dependencies.tokens.add(tokenId);
    const aliasId = readIdValue(token.alias);
    if (aliasId) dependencies.tokens.add(aliasId);
  }

  const components = Array.isArray(doc.components) ? doc.components : [];
  for (const component of components) {
    if (!isPlainObject(component)) continue;
    const componentId = readIdValue(component.id);
    if (componentId) dependencies.components.add(componentId);
    if (Array.isArray(component.nodes)) {
      for (const node of component.nodes) collectNodeDependencies(node, dependencies);
    }
  }

  const pages = Array.isArray(manifest.pages) ? manifest.pages : [];
  for (const page of pages) {
    if (!isPlainObject(page) || !Array.isArray(page.nodes)) continue;
    for (const node of page.nodes) collectNodeDependencies(node, dependencies);
  }
  const formatVersion =
    typeof manifest.format_version === "number" && Number.isFinite(manifest.format_version)
      ? manifest.format_version
      : 1;
  const revision =
    typeof manifest.revision === "number" && Number.isFinite(manifest.revision)
      ? manifest.revision
      : 0;

  return {
    formatVersion,
    documentId: readIdValue(manifest.document_id),
    projectId: readIdValue(manifest.project_id),
    title: typeof manifest.title === "string" ? manifest.title : "",
    revision,
    tokens,
    dependencies: {
      assets: Array.from(dependencies.assets).sort(),
      components: Array.from(dependencies.components).sort(),
      tokens: Array.from(dependencies.tokens).sort(),
    },
  };
}

interface ComputedArchiveMeta {
  documentBytes: Uint8Array;
  document: NonNullable<AssetManifest["document"]>;
  tokens: NonNullable<AssetManifest["tokens"]>;
  dependencies: NonNullable<AssetManifest["dependencies"]>;
}

async function computeArchiveMeta(
  document: unknown,
  exactDocumentBytes?: Uint8Array,
): Promise<ComputedArchiveMeta> {
  const documentBytes =
    exactDocumentBytes ?? new TextEncoder().encode(JSON.stringify(document ?? null));
  const structure = readDocumentStructure(document);
  const tokensJson = JSON.stringify(structure.tokens);
  const dependenciesJson = JSON.stringify(structure.dependencies);
  return {
    documentBytes,
    document: {
      entry: DOCUMENT_ENTRY,
      sha256: await sha256Hex(documentBytes),
      byte_size: documentBytes.byteLength,
      format_version: structure.formatVersion,
      document_id: structure.documentId,
      project_id: structure.projectId,
      title: structure.title,
      revision: structure.revision,
    },
    tokens: {
      count: structure.tokens.length,
      sha256: await sha256Hex(tokensJson),
    },
    dependencies: {
      assets: structure.dependencies.assets,
      components: structure.dependencies.components,
      tokens: structure.dependencies.tokens,
      sha256: await sha256Hex(dependenciesJson),
    },
  };
}

function validateAssetEntry(key: string, entry: unknown): string | null {
  if (!isPlainObject(entry)) return `Invalid asset entry in manifest: ${key}`;
  if (typeof entry.sha256 !== "string" || entry.sha256 !== key) {
    return `Manifest asset key mismatch for ${key}.`;
  }
  if (typeof entry.mime_type !== "string" || entry.mime_type.length === 0) {
    return `Invalid asset MIME type in manifest: ${key}`;
  }
  if (typeof entry.byte_size !== "number" || !Number.isInteger(entry.byte_size) || entry.byte_size < 0) {
    return `Invalid asset byte size in manifest: ${key}`;
  }
  if (!isPlainObject(entry.dimensions) || typeof entry.dimensions.width !== "number" || typeof entry.dimensions.height !== "number") {
    return `Invalid asset dimensions in manifest: ${key}`;
  }
  return null;
}

/** Encode archive entries into the length-prefixed .lhproj container. */
export function encodeArchiveBytes(entries: ArchiveEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const encoded = entries.map((entry) => ({
    name: encoder.encode(entry.name),
    data: entry.data,
  }));
  let total = 0;
  for (const entry of encoded) total += 4 + entry.name.length + 4 + entry.data.length;
  const bytes = new Uint8Array(total);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 0;
  for (const entry of encoded) {
    view.setUint32(offset, entry.name.length, true);
    offset += 4;
    bytes.set(entry.name, offset);
    offset += entry.name.length;
    view.setUint32(offset, entry.data.length, true);
    offset += 4;
    bytes.set(entry.data, offset);
    offset += entry.data.length;
  }
  return bytes;
}

/** Decode the length-prefixed .lhproj container. Truncated/trailing bytes fail.
 * SE09: entry count, total size, name length and depth caps are enforced here,
 * before entry data is copied out, and a parse-time budget stops runaway input. */
export function decodeArchiveBytes(bytes: Uint8Array, options?: ArchiveParseOptions): ArchiveDecodeResult {
  const limits = resolveLimits(options);
  const startedAt = (options?.budget?.now ?? (() => performance.now()))();
  const entries: ArchiveEntry[] = [];
  const errors: string[] = [];
  const decoder = new TextDecoder();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const seen = new Set<string>();
  let offset = 0;
  let totalBytes = 0;

  if (bytes.byteLength === 0) {
    return { ok: false, entries: [], errors: ["Archive is empty."] };
  }

  while (offset < bytes.byteLength) {
    if (budgetExceeded(options?.budget, ARCHIVE_PARSE_BUDGET_MS, startedAt)) {
      errors.push("Archive parse exceeded the time budget.");
      return { ok: false, entries: [], errors };
    }
    if (offset + 4 > bytes.byteLength) {
      errors.push("Truncated archive entry name length.");
      return { ok: false, entries: [], errors };
    }
    const nameLength = view.getUint32(offset, true);
    offset += 4;
    if (nameLength === 0 || nameLength > bytes.byteLength - offset) {
      errors.push("Invalid or truncated archive entry name.");
      return { ok: false, entries: [], errors };
    }
    if (nameLength > limits.maxNameBytes) {
      errors.push(`Archive entry name exceeds maximum length (${nameLength} bytes).`);
      return { ok: false, entries: [], errors };
    }
    const name = decoder.decode(bytes.subarray(offset, offset + nameLength));
    offset += nameLength;
    const nameDepth = name.split("/").length;
    if (nameDepth > limits.maxDepth) {
      errors.push(`Entry exceeds maximum depth (${nameDepth}): ${name}`);
      return { ok: false, entries: [], errors };
    }
    if (offset + 4 > bytes.byteLength) {
      errors.push(`Truncated archive data length for ${name}.`);
      return { ok: false, entries: [], errors };
    }
    const dataLength = view.getUint32(offset, true);
    offset += 4;
    if (dataLength > bytes.byteLength - offset) {
      errors.push(`Truncated archive data for ${name}.`);
      return { ok: false, entries: [], errors };
    }
    if (entries.length + 1 > limits.maxEntries) {
      errors.push(`Archive exceeds maximum entry count (${entries.length + 1}).`);
      return { ok: false, entries: [], errors };
    }
    if (totalBytes + dataLength > limits.maxTotalBytes) {
      errors.push(`Archive exceeds maximum size (${totalBytes + dataLength} bytes).`);
      return { ok: false, entries: [], errors };
    }
    if (seen.has(name)) {
      errors.push(`Duplicate archive entry: ${name}`);
      return { ok: false, entries: [], errors };
    }
    seen.add(name);
    totalBytes += dataLength;
    entries.push({ name, data: bytes.slice(offset, offset + dataLength) });
    offset += dataLength;
  }

  return { ok: true, entries, errors: [] };
}

export async function packArchive(options: ExportArchiveOptions): Promise<ArchiveResult> {
  const errors: string[] = [];
  const manifestAssets = options.manifest?.assets ?? {};
  const entries: ArchiveEntry[] = [];
  const assetEntries = Object.entries(options.assets);

  // Validate unsafe asset paths first, matching the existing rejection contract.
  for (const [sha256] of assetEntries) {
    if (isUnsafeEntryName(sha256)) {
      errors.push(`Unsafe asset path rejected: ${sha256}`);
      return { ok: false, errors };
    }
  }
  for (const sha256 of Object.keys(manifestAssets)) {
    if (isUnsafeEntryName(sha256)) {
      errors.push(`Unsafe asset path rejected: ${sha256}`);
      return { ok: false, errors };
    }
  }

  const normalizedAssets: Record<string, AssetEntry> = {};
  for (const [sha256, bytes] of assetEntries) {
    const rawEntry = manifestAssets[sha256];
    if (rawEntry === undefined) {
      errors.push(`Manifest is missing asset entry: ${sha256}`);
      return { ok: false, errors };
    }
    const entryError = validateAssetEntry(sha256, rawEntry);
    if (entryError) {
      errors.push(entryError);
      return { ok: false, errors };
    }
    if (rawEntry.byte_size !== bytes.byteLength) {
      errors.push(
        `Asset byte size mismatch for ${sha256}: manifest ${rawEntry.byte_size}, archive ${bytes.byteLength}.`,
      );
      return { ok: false, errors };
    }
    const digest = await sha256Hex(bytes);
    if (digest !== sha256) {
      errors.push(`SHA-256 mismatch for asset ${sha256}: computed ${digest}.`);
      return { ok: false, errors };
    }
    normalizedAssets[sha256] = { ...rawEntry };
  }
  for (const sha256 of Object.keys(manifestAssets)) {
    if (!(sha256 in options.assets)) {
      errors.push(`Manifest references missing asset: ${sha256}`);
      return { ok: false, errors };
    }
  }

  const meta = await computeArchiveMeta(options.document);
  const manifest: AssetManifest = {
    ...options.manifest,
    archive_version: LHPROJ_ARCHIVE_VERSION,
    format_version: meta.document.format_version,
    document: meta.document,
    tokens: meta.tokens,
    dependencies: meta.dependencies,
    assets: normalizedAssets,
  };

  const encoder = new TextEncoder();
  const manifestBytes = encoder.encode(JSON.stringify(manifest, null, 2));
  entries.push({ name: MANIFEST_ENTRY, data: manifestBytes });
  entries.push({ name: DOCUMENT_ENTRY, data: meta.documentBytes });
  for (const [sha256, bytes] of assetEntries) {
    entries.push({ name: `${ASSETS_PREFIX}${sha256}`, data: bytes });
  }

  let totalBytes = 0;
  for (const entry of entries) totalBytes += entry.data.length;
  if (totalBytes > ARCHIVE_LIMITS.maxTotalBytes) {
    errors.push(`Archive exceeds maximum size (${totalBytes} bytes).`);
    return { ok: false, errors };
  }
  if (entries.length > ARCHIVE_LIMITS.maxEntries) {
    errors.push(`Archive exceeds maximum entry count (${entries.length}).`);
    return { ok: false, errors };
  }
  const depth = Math.max(...entries.map((entry) => entry.name.split("/").length), 1);
  if (depth > ARCHIVE_LIMITS.maxDepth) {
    errors.push(`Archive exceeds maximum entry depth (${depth}).`);
    return { ok: false, errors };
  }

  const bytes = encodeArchiveBytes(entries);
  return {
    ok: true,
    archive: {
      manifest,
      document: options.document,
      assets: options.assets,
    },
    entries,
    bytes,
    errors: [],
  };
}

export async function unpackArchive(
  entries: ArchiveEntry[],
  options?: ArchiveParseOptions,
): Promise<ArchiveResult> {
  const limits = resolveLimits(options);
  const startedAt = (options?.budget?.now ?? (() => performance.now()))();
  const errors: string[] = [];

  let manifest: AssetManifest | null = null;
  let document: unknown = null;
  let documentBytes: Uint8Array | null = null;
  const assets: Record<string, Uint8Array> = {};
  const seenEntries = new Set<string>();
  const normalizedNames = new Map<string, string>();

  let totalBytes = 0;
  let entryCount = 0;

  // SE09: distinct raw names that normalize to the same path conflict and
  // invalidate the whole package. Checked up front, before any entry is
  // processed or hashed (filesystem normalization collisions).
  for (const entry of entries) {
    const normalized = normalizeEntryName(entry.name);
    const prior = normalizedNames.get(normalized);
    if (prior !== undefined && prior !== entry.name) {
      errors.push(`Path conflict after normalization: "${prior}" and "${entry.name}".`);
      return { ok: false, errors };
    }
    normalizedNames.set(normalized, entry.name);
  }

  for (const entry of entries) {
    if (budgetExceeded(options?.budget, ARCHIVE_PARSE_BUDGET_MS, startedAt)) {
      errors.push("Archive parse exceeded the time budget.");
      return { ok: false, errors };
    }
    if (isUnsafeEntryName(entry.name)) {
      errors.push(`Unsafe path traversal entry rejected: ${entry.name}`);
      return { ok: false, errors };
    }
    if (seenEntries.has(entry.name)) {
      errors.push(`Duplicate archive entry: ${entry.name}`);
      return { ok: false, errors };
    }
    seenEntries.add(entry.name);

    const nameBytes = new TextEncoder().encode(entry.name).byteLength;
    if (nameBytes > limits.maxNameBytes) {
      errors.push(`Archive entry name exceeds maximum length (${nameBytes} bytes).`);
      return { ok: false, errors };
    }

    const parts = entry.name.split("/");
    let depth = 0;
    for (let i = 0; i < parts.length; i++) {
      if (parts[i] === "" || parts[i] === "." || parts[i] === "..") {
        errors.push(`Unsafe path component in entry: ${entry.name}`);
        return { ok: false, errors };
      }
      depth += 1;
    }
    if (depth > limits.maxDepth) {
      errors.push(`Entry exceeds maximum depth (${depth}): ${entry.name}`);
      return { ok: false, errors };
    }

    // SE09: enforce count/size caps incrementally, before processing the entry.
    entryCount += 1;
    if (entryCount > limits.maxEntries) {
      errors.push(`Archive exceeds maximum entry count (${entryCount}).`);
      return { ok: false, errors };
    }
    totalBytes += entry.data.length;
    if (totalBytes > limits.maxTotalBytes) {
      errors.push(`Archive exceeds maximum size (${totalBytes} bytes).`);
      return { ok: false, errors };
    }

    if (entry.name === MANIFEST_ENTRY) {
      try {
        manifest = JSON.parse(new TextDecoder().decode(entry.data));
      } catch {
        errors.push(`Failed to parse ${MANIFEST_ENTRY}.`);
        return { ok: false, errors };
      }
    } else if (entry.name === DOCUMENT_ENTRY) {
      try {
        document = JSON.parse(new TextDecoder().decode(entry.data));
        documentBytes = entry.data;
      } catch {
        errors.push(`Failed to parse ${DOCUMENT_ENTRY}.`);
        return { ok: false, errors };
      }
    } else if (entry.name.startsWith(ASSETS_PREFIX)) {
      const sha256 = entry.name.slice(ASSETS_PREFIX.length);
      // Verify SHA-256 integrity: the file name must equal the digest of the bytes.
      const expected = await sha256Hex(entry.data);
      if (expected !== sha256) {
        errors.push(
          `SHA-256 mismatch for asset ${sha256}: expected ${sha256}, computed ${expected}.`,
        );
        return { ok: false, errors };
      }
      assets[sha256] = entry.data;
    } else {
      errors.push(`Unknown archive entry: ${entry.name}`);
      return { ok: false, errors };
    }
  }

  if (!manifest) {
    errors.push(`Missing ${MANIFEST_ENTRY} in archive.`);
    return { ok: false, errors };
  }
  if (document === null) {
    errors.push(`Missing ${DOCUMENT_ENTRY} in archive.`);
    return { ok: false, errors };
  }

  // Validate the manifest shape and entry caps.
  if (!isPlainObject(manifest) || !("assets" in manifest)) {
    errors.push(`${MANIFEST_ENTRY} must contain an assets object.`);
    return { ok: false, errors };
  }
  const manifestAssets = manifest.assets;
  if (!isPlainObject(manifestAssets)) {
    errors.push(`${MANIFEST_ENTRY} must contain an assets object.`);
    return { ok: false, errors };
  }
  for (const [sha256, entry] of Object.entries(manifestAssets)) {
    const entryError = validateAssetEntry(sha256, entry);
    if (entryError) {
      errors.push(entryError);
      return { ok: false, errors };
    }
    if (!(sha256 in assets)) {
      errors.push(`Manifest references missing asset: ${sha256}`);
      return { ok: false, errors };
    }
    const bytes = assets[sha256]!;
    const raw = entry as AssetEntry;
    if (bytes.length !== raw.byte_size) {
      errors.push(
        `Asset byte size mismatch for ${sha256}: manifest ${raw.byte_size}, archive ${bytes.length}.`,
      );
      return { ok: false, errors };
    }
  }
  for (const sha256 of Object.keys(assets)) {
    if (!(sha256 in manifestAssets)) {
      errors.push(`Archive contains undeclared asset: ${sha256}`);
      return { ok: false, errors };
    }
  }

  const archiveVersion = manifest.archive_version;
  if (archiveVersion === undefined) {
    errors.push(
      "manifest.json is incomplete: missing archive_version 1 and content hashes.",
    );
    return { ok: false, errors };
  }
  if (typeof archiveVersion !== "number" || !Number.isInteger(archiveVersion)) {
    errors.push("manifest.json has an invalid archive_version.");
    return { ok: false, errors };
  }
  if (archiveVersion !== LHPROJ_ARCHIVE_VERSION) {
    errors.push(
      archiveVersion > LHPROJ_ARCHIVE_VERSION
        ? `Unsupported archive_version ${archiveVersion}; this build supports version ${LHPROJ_ARCHIVE_VERSION}.`
        : `Invalid archive_version ${archiveVersion}; expected version ${LHPROJ_ARCHIVE_VERSION}.`,
    );
    return { ok: false, errors };
  }

  const meta = await computeArchiveMeta(document, documentBytes ?? undefined);
  if (meta.document.format_version !== 1) {
    errors.push(
      `Unsupported document format_version ${meta.document.format_version}; this build supports version 1.`,
    );
    return { ok: false, errors };
  }
  if (!isPlainObject(manifest.document)) {
    errors.push("manifest.json is incomplete: missing document summary.");
    return { ok: false, errors };
  }
  const documentSummary = manifest.document;
  const documentChecks: Array<[string, unknown, unknown]> = [
    ["entry", documentSummary.entry, meta.document.entry],
    ["sha256", documentSummary.sha256, meta.document.sha256],
    ["byte_size", documentSummary.byte_size, meta.document.byte_size],
    ["format_version", documentSummary.format_version, meta.document.format_version],
    ["document_id", documentSummary.document_id, meta.document.document_id],
    ["project_id", documentSummary.project_id, meta.document.project_id],
    ["title", documentSummary.title, meta.document.title],
    ["revision", documentSummary.revision, meta.document.revision],
  ];
  for (const [field, actual, expected] of documentChecks) {
    if (actual !== expected) {
      errors.push(
        `manifest.json document.${field} mismatch: archive ${String(actual)}, computed ${String(expected)}.`,
      );
      return { ok: false, errors };
    }
  }
  if (!isPlainObject(manifest.tokens)) {
    errors.push("manifest.json is incomplete: missing tokens summary.");
    return { ok: false, errors };
  }
  if (
    manifest.tokens.count !== meta.tokens.count ||
    manifest.tokens.sha256 !== meta.tokens.sha256
  ) {
    errors.push("manifest.json tokens summary does not match document tokens.");
    return { ok: false, errors };
  }
  if (!isPlainObject(manifest.dependencies)) {
    errors.push("manifest.json is incomplete: missing dependency summary.");
    return { ok: false, errors };
  }
  const dependencies = manifest.dependencies;
  if (
    !Array.isArray(dependencies.assets) ||
    !Array.isArray(dependencies.components) ||
    !Array.isArray(dependencies.tokens) ||
    JSON.stringify(dependencies.assets) !== JSON.stringify(meta.dependencies.assets) ||
    JSON.stringify(dependencies.components) !== JSON.stringify(meta.dependencies.components) ||
    JSON.stringify(dependencies.tokens) !== JSON.stringify(meta.dependencies.tokens) ||
    dependencies.sha256 !== meta.dependencies.sha256
  ) {
    errors.push("manifest.json dependency summary does not match document references.");
    return { ok: false, errors };
  }
  for (const sha256 of meta.dependencies.assets) {
    if (!(sha256 in manifestAssets)) {
      errors.push(`Document references asset missing from archive: ${sha256}`);
      return { ok: false, errors };
    }
  }

  return {
    ok: true,
    archive: { manifest, document, assets },
    entries,
    errors: [],
  };
}

/** Decode and validate the length-prefixed .lhproj byte container. */
export async function unpackArchiveBytes(
  bytes: Uint8Array,
  options?: ArchiveParseOptions,
): Promise<ArchiveResult> {
  const decoded = decodeArchiveBytes(bytes, options);
  if (!decoded.ok) {
    return { ok: false, errors: decoded.errors };
  }
  return unpackArchive(decoded.entries, options);
}

export async function hashBytes(data: Uint8Array): Promise<string> {
  return sha256Hex(data);
}
