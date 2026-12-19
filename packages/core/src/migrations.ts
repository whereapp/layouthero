// Format version checks and migration helpers (RS08 / RS09).
// Framework-free: no DOM, React or storage imports.

import { LHPROJ_ARCHIVE_VERSION } from "./types";

export const CURRENT_DOCUMENT_FORMAT_VERSION = 1;
export const CURRENT_ARCHIVE_VERSION = LHPROJ_ARCHIVE_VERSION;

/**
 * Features this build can read. A package/document that declares any other
 * value in `required_features` needs a newer build and is refused before
 * deserialization so it is never downgraded or saved lossily.
 */
export const SUPPORTED_FORMAT_FEATURES = [
  "document.format.1",
  "text.body",
  "tokens.modes",
  "components.variants",
  "components.properties",
  "components.slots",
] as const;

export interface ArchiveMigrationOptions {
  /** Called before every migration or verification step. A throw interrupts the migration. */
  onBeforeStep?: (step: string, index: number) => void;
  /** Called after every completed migration step. */
  onAfterStep?: (step: string, index: number) => void;
}

export interface NewerFormatDetected {
  archiveVersion?: number;
  formatVersion?: number;
  requiredFeatures: string[];
}

export interface NewerFormatNotice {
  newerFormat: true;
  preserveOriginal: true;
  downgrade: "forbidden";
  updateRequired: true;
  detected: NewerFormatDetected;
  supported: {
    archiveVersion: number;
    formatVersion: number;
    features: string[];
  };
  unsupportedFeatures: string[];
  message: string;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readRequiredFeatures(
  raw: unknown,
): { ok: true; features: string[] } | { ok: false; message: string } {
  if (raw === undefined || raw === null) return { ok: true, features: [] };
  if (!Array.isArray(raw)) {
    return { ok: false, message: "manifest.required_features must be an array of strings" };
  }
  const features: string[] = [];
  for (const item of raw) {
    if (typeof item !== "string" || item.length === 0) {
      return { ok: false, message: "manifest.required_features must contain non-empty strings" };
    }
    if (!features.includes(item)) features.push(item);
  }
  features.sort();
  return { ok: true, features };
}

export function listUnsupportedFeatures(features: readonly string[]): string[] {
  const supported = new Set<string>(SUPPORTED_FORMAT_FEATURES);
  return features.filter((feature) => !supported.has(feature)).sort();
}

/** Compute the required feature list for a current-format document. */
export function computeRequiredFeatures(document: unknown): string[] {
  const features = new Set<string>(["document.format.1"]);
  const doc = isPlainRecord(document) ? document : {};
  const manifest = isPlainRecord(doc.manifest) ? doc.manifest : {};
  const inspectNode = (node: unknown): void => {
    if (!isPlainRecord(node)) return;
    if (node.text !== undefined && node.text !== null) features.add("text.body");
  };
  const pages = Array.isArray(manifest.pages) ? manifest.pages : [];
  for (const page of pages) {
    if (!isPlainRecord(page) || !Array.isArray(page.nodes)) continue;
    for (const node of page.nodes) inspectNode(node);
  }
  const tokens = Array.isArray(doc.tokens) ? doc.tokens : [];
  for (const token of tokens) {
    if (isPlainRecord(token) && token.modes !== undefined && token.modes !== null) {
      features.add("tokens.modes");
    }
  }
  const components = Array.isArray(doc.components) ? doc.components : [];
  for (const component of components) {
    if (!isPlainRecord(component)) continue;
    const hasAxes = Array.isArray(component.variant_axes) && component.variant_axes.length > 0;
    const hasVariants = Array.isArray(component.variants) && component.variants.length > 0;
    if (hasAxes || hasVariants) features.add("components.variants");
    if (Array.isArray(component.properties) && component.properties.length > 0) {
      features.add("components.properties");
    }
    if (Array.isArray(component.slots) && component.slots.length > 0) {
      features.add("components.slots");
    }
    if (Array.isArray(component.nodes)) {
      for (const node of component.nodes) inspectNode(node);
    }
  }
  return Array.from(features).sort();
}

export function createNewerFormatNotice(params: {
  archiveVersion?: number;
  formatVersion?: number;
  requiredFeatures?: readonly string[];
}): NewerFormatNotice {
  const requiredFeatures = Array.from(new Set(params.requiredFeatures ?? [])).sort();
  const unsupportedFeatures = listUnsupportedFeatures(requiredFeatures);
  const parts: string[] = [];
  if (params.archiveVersion !== undefined) {
    parts.push(`archive_version ${params.archiveVersion} (supported: ${CURRENT_ARCHIVE_VERSION})`);
  }
  if (params.formatVersion !== undefined) {
    parts.push(
      `format_version ${params.formatVersion} (supported: ${CURRENT_DOCUMENT_FORMAT_VERSION})`,
    );
  }
  if (unsupportedFeatures.length > 0) {
    parts.push(`required features: ${unsupportedFeatures.join(", ")}`);
  }
  const message = `This file requires a newer version of LayoutHero (${parts.join("; ")}). Update LayoutHero to open it. The original file was not changed and can be kept.`;
  return {
    newerFormat: true,
    preserveOriginal: true,
    downgrade: "forbidden",
    updateRequired: true,
    detected: {
      ...(params.archiveVersion !== undefined ? { archiveVersion: params.archiveVersion } : {}),
      ...(params.formatVersion !== undefined ? { formatVersion: params.formatVersion } : {}),
      requiredFeatures,
    },
    supported: {
      archiveVersion: CURRENT_ARCHIVE_VERSION,
      formatVersion: CURRENT_DOCUMENT_FORMAT_VERSION,
      features: [...SUPPORTED_FORMAT_FEATURES],
    },
    unsupportedFeatures,
    message,
  };
}

export function isNewerDocumentVersion(version: number): boolean {
  return version > CURRENT_DOCUMENT_FORMAT_VERSION;
}

export function isNewerArchiveVersion(version: number): boolean {
  return version > CURRENT_ARCHIVE_VERSION;
}

/**
 * Inspect a raw document JSON object for version and required features before
 * deserializing it into the typed model. Returns a newer-format notice when
 * this build must refuse it.
 */
export function inspectRawDocumentForNewerFormat(
  raw: unknown,
): { newerFormat?: NewerFormatNotice; formatVersion?: number; requiredFeatures: string[] } {
  const doc = isPlainRecord(raw) ? raw : {};
  const manifest = isPlainRecord(doc.manifest) ? doc.manifest : null;
  if (!manifest) return { requiredFeatures: [] };
  const version =
    typeof manifest.format_version === "number" && Number.isInteger(manifest.format_version)
      ? manifest.format_version
      : undefined;
  const readFeatures = readRequiredFeatures(manifest.required_features);
  const requiredFeatures = readFeatures.ok ? readFeatures.features : [];
  const invalidFeatures = !readFeatures.ok;
  const newerVersion = version !== undefined && isNewerDocumentVersion(version);
  const unsupported = listUnsupportedFeatures(requiredFeatures);
  if (newerVersion || unsupported.length > 0) {
    return {
      newerFormat: createNewerFormatNotice({
        ...(version !== undefined ? { formatVersion: version } : {}),
        requiredFeatures: invalidFeatures ? ["<invalid required_features>"] : requiredFeatures,
      }),
      ...(version !== undefined ? { formatVersion: version } : {}),
      requiredFeatures,
    };
  }
  return {
    ...(version !== undefined ? { formatVersion: version } : {}),
    requiredFeatures,
  };
}

function defaultLegacyNodes(nodes: unknown): void {
  if (!Array.isArray(nodes)) return;
  for (const node of nodes) {
    if (!isPlainRecord(node)) continue;
    if (node.asset_ref === undefined) node.asset_ref = null;
    if (node.component_ref === undefined) node.component_ref = null;
    if (node.overrides === undefined) node.overrides = {};
    if (node.semantic_role === undefined) node.semantic_role = null;
  }
}

export type LegacyV0NormalizeResult =
  | { ok: true; value: Record<string, unknown>; steps: string[] }
  | { ok: false; errorCode: string; message: string; details?: unknown };

/**
 * Stage 1 of the document migration chain: format_version 0 -> 1.
 * Works on a deep copy so the caller's original object/bytes are never mutated.
 */
export function normalizeLegacyV0DocumentRaw(raw: Record<string, unknown>): LegacyV0NormalizeResult {
  const clone = JSON.parse(JSON.stringify(raw)) as Record<string, unknown>;
  if (clone.tokens === undefined) clone.tokens = [];
  if (clone.components === undefined) clone.components = [];
  if (!isPlainRecord(clone.manifest)) {
    return { ok: false, errorCode: "INVALID_TYPE", message: "Document.manifest must be an object" };
  }
  const manifest = clone.manifest;
  manifest.format_version = CURRENT_DOCUMENT_FORMAT_VERSION;
  if (manifest.active_branch === undefined) manifest.active_branch = null;
  const rev = manifest.revision;
  if (typeof rev !== "number" || !Number.isInteger(rev) || rev < 0) {
    return {
      ok: false,
      errorCode: "INVALID_TYPE",
      message: "manifest.revision must be a non-negative integer",
    };
  }
  if (!Number.isSafeInteger(rev) || rev >= Number.MAX_SAFE_INTEGER) {
    return {
      ok: false,
      errorCode: "INVALID_FORMAT",
      message: "manifest.revision overflow",
      details: { revision: rev },
    };
  }
  manifest.revision = rev + 1;
  if (Array.isArray(manifest.pages)) {
    for (const page of manifest.pages) {
      if (isPlainRecord(page)) defaultLegacyNodes(page.nodes);
    }
  }
  if (Array.isArray(clone.components)) {
    for (const component of clone.components) {
      if (!isPlainRecord(component)) continue;
      if (component.overrides_whitelist === undefined) component.overrides_whitelist = [];
      defaultLegacyNodes(component.nodes);
    }
  }
  return { ok: true, value: clone, steps: ["document:0->1"] };
}

/** Raw archive v0 manifest shape: only archive_version and assets are required. */
export interface LegacyV0ManifestShape {
  archive_version: 0;
  assets: Record<string, unknown>;
  required_features?: unknown;
}

export function isLegacyV0Archive(manifest: Record<string, unknown>): boolean {
  return manifest.archive_version === 0;
}
