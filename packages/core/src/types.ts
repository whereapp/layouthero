// Asset manifest entry types — M2-02.
// No secrets or absolute filesystem paths are ever stored.

export interface AssetDimensions {
  width: number;
  height: number;
}

export interface AssetEntry {
  /** SHA-256 hex digest of the asset bytes. Used as the content-addressed file name. */
  sha256: string;
  /** MIME type (e.g. image/svg+xml, image/png, image/jpeg). */
  mime_type: string;
  /** Byte size of the asset. */
  byte_size: number;
  /** Intrinsic dimensions for raster/vector assets. */
  dimensions: AssetDimensions;
  /** Optional license identifier (SPDX or custom). */
  license?: string;
  /** Optional source URL or attribution text. No secrets, no absolute filesystem paths. */
  source?: string;
}

export interface SanitizeDiagnostic {
  /** Human-readable description of what was stripped or flagged. */
  message: string;
  /** Severity: stripped content was removed, unsupported content was rejected. */
  severity: "stripped" | "unsupported" | "warning";
  /** Location hint within the source (e.g. attribute name, element name). */
  location?: string;
}

export interface SanitizedSvg {
  svg: string;
  diagnostics: SanitizeDiagnostic[];
}

export interface ImportArchive {
  manifest: AssetManifest;
  document: unknown; // Document v1 JSON
  assets: Record<string, Uint8Array>; // sha256 -> bytes
}

export interface ExportArchiveOptions {
  document: unknown;
  assets: Record<string, Uint8Array>;
  manifest: AssetManifest;
}

export interface AssetManifest {
  assets: Record<string, AssetEntry>;
}

// Size caps — M2-02 acceptance.
export const MAX_ASSET_BYTES = 10 * 1024 * 1024; // 10 MB per asset
export const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024; // 100 MB archive
export const MAX_ARCHIVE_ENTRIES = 1000;
export const MAX_ARCHIVE_DEPTH = 16;

// Executable/unsafe URI schemes stripped from SVG.
export const UNSAFE_URI_SCHEMES = ["javascript:", "data:", "vbscript:", "file:"];

// Event handler attribute prefixes stripped from SVG.
const EVENT_HANDLER_PREFIX = "on";

// Elements stripped entirely from SVG.
export const STRIPPED_ELEMENTS = new Set(["script"]);

// Elements that create unsafe external references.
export const UNSAFE_ELEMENTS = new Set(["foreignobject"]);

export function isUnsafeUri(value: string): boolean {
  const lower = value.toLowerCase();
  return UNSAFE_URI_SCHEMES.some((scheme) => lower.startsWith(scheme));
}

export function isEventHandlerAttribute(name: string): boolean {
  return name.toLowerCase().startsWith(EVENT_HANDLER_PREFIX);
}
