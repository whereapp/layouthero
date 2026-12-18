// .lhproj archive pack/unpack — M2-02.
// Portable archive: manifest.json + document.json + assets/<sha256>.
// Path traversal (.., absolute paths, symlink-like names) is rejected.
// SHA-256 integrity is verified before commit.

import type {
  AssetEntry,
  AssetManifest,
  ExportArchiveOptions,
  ImportArchive,
} from "./types";
import { sha256Hex } from "./hash";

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

export function packArchive(options: ExportArchiveOptions): ArchiveResult {
  const errors: string[] = [];

  let totalBytes = 0;
  let entryCount = 0;

  const entries: ArchiveEntry[] = [];

  // manifest.json
  const manifestBytes = new TextEncoder().encode(
    JSON.stringify(options.manifest, null, 2),
  );
  totalBytes += manifestBytes.length;
  entryCount += 1;
  entries.push({ name: MANIFEST_ENTRY, data: manifestBytes });

  // document.json
  const documentBytes = new TextEncoder().encode(JSON.stringify(options.document));
  totalBytes += documentBytes.length;
  entryCount += 1;
  entries.push({ name: DOCUMENT_ENTRY, data: documentBytes });

  // assets/<sha256>
  for (const [sha256, bytes] of Object.entries(options.assets)) {
    if (isUnsafeEntryName(sha256)) {
      errors.push(`Unsafe asset path rejected: ${sha256}`);
      return { ok: false, errors };
    }
    const assetName = `${ASSETS_PREFIX}${sha256}`;
    totalBytes += bytes.length;
    entryCount += 1;
    entries.push({ name: assetName, data: bytes });
  }

  if (totalBytes > 100 * 1024 * 1024) {
    errors.push(`Archive exceeds maximum size (${totalBytes} bytes).`);
    return { ok: false, errors };
  }
  if (entryCount > 1000) {
    errors.push(`Archive exceeds maximum entry count (${entryCount}).`);
    return { ok: false, errors };
  }

  const depth = Math.max(
    ...entries.map((e) => e.name.split("/").length),
    1,
  );
  if (depth > 16) {
    errors.push(`Archive exceeds maximum entry depth (${depth}).`);
    return { ok: false, errors };
  }

  return {
    ok: true,
    archive: {
      manifest: options.manifest,
      document: options.document,
      assets: options.assets,
    },
    errors: [],
  };
}

export async function unpackArchive(entries: ArchiveEntry[]): Promise<ArchiveResult> {
  const errors: string[] = [];

  let manifest: AssetManifest | null = null;
  let document: unknown = null;
  const assets: Record<string, Uint8Array> = {};

  let totalBytes = 0;
  let entryCount = 0;

  for (const entry of entries) {
    if (isUnsafeEntryName(entry.name)) {
      errors.push(`Unsafe path traversal entry rejected: ${entry.name}`);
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
    if (depth > 16) {
      errors.push(`Entry exceeds maximum depth (${depth}): ${entry.name}`);
      return { ok: false, errors };
    }

    totalBytes += entry.data.length;
    entryCount += 1;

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
  if (!manifest || typeof manifest !== "object" || !("assets" in manifest)) {
    errors.push(`${MANIFEST_ENTRY} must contain an assets object.`);
    return { ok: false, errors };
  }
  const manifestAssets = (manifest as AssetManifest).assets;
  for (const [sha256, entry] of Object.entries(manifestAssets ?? {})) {
    const assetEntry = entry as AssetEntry | undefined;
    if (
      !assetEntry ||
      typeof assetEntry.sha256 !== "string" ||
      typeof assetEntry.mime_type !== "string" ||
      typeof assetEntry.byte_size !== "number"
    ) {
      errors.push(`Invalid asset entry in manifest: ${sha256}`);
      return { ok: false, errors };
    }
    if (!(sha256 in assets)) {
      errors.push(`Manifest references missing asset: ${sha256}`);
      return { ok: false, errors };
    }
    const bytes = assets[sha256];
    if (bytes.length !== assetEntry.byte_size) {
      errors.push(
        `Asset byte size mismatch for ${sha256}: manifest ${assetEntry.byte_size}, archive ${bytes.length}.`,
      );
      return { ok: false, errors };
    }
  }

  if (totalBytes > 100 * 1024 * 1024) {
    errors.push(`Archive exceeds maximum size (${totalBytes} bytes).`);
    return { ok: false, errors };
  }
  if (entryCount > 1000) {
    errors.push(`Archive exceeds maximum entry count (${entryCount}).`);
    return { ok: false, errors };
  }

  return {
    ok: true,
    archive: { manifest, document, assets },
    errors: [],
  };
}

export async function hashBytes(data: Uint8Array): Promise<string> {
  return sha256Hex(data);
}
