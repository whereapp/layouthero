// Local export bundle for the Deliver route: HTML/CSS, TSX, handoff report and .lhproj archive.
// All generation is local; nothing is uploaded and the document is never mutated.
import { packArchive, type AssetManifest, type Document } from "@layouthero/core";
import { exportHtml, exportReact } from "@layouthero/export";
// Use the browser-safe handoff report module; the package root also exports Node-only Git helpers.
import {
  generateHandoffReport,
  handoffFileName,
  serializeHandoff,
} from "@layouthero/handoff/src/handoff.ts";
import type { HandoffReport } from "@layouthero/handoff/src/types.ts";
import type { ProjectStorageSession } from "../storage/index";

export type ExportFileKind = "html" | "css" | "tsx" | "json" | "lhproj";

export interface ExportFileEntry {
  path: string;
  kind: ExportFileKind;
  mimeType: string;
  size: number;
  text?: string;
  bytes?: Uint8Array;
}

export interface ExportDiagnosticEntry {
  ruleId: string;
  severity: "error" | "warning" | "info";
  message: string;
  nodeId?: string;
  source: "export" | "handoff";
}

export interface ExportBundle {
  documentTitle: string;
  revision: number;
  generatedAt: string;
  handoffStatus: HandoffReport["status"];
  assetCount: number;
  files: ExportFileEntry[];
  diagnostics: ExportDiagnosticEntry[];
}

export type BuildExportBundleResult =
  | { ok: true; value: ExportBundle }
  | { ok: false; error: string };

function kindForPath(filePath: string): ExportFileKind {
  if (filePath.endsWith(".html")) return "html";
  if (filePath.endsWith(".css")) return "css";
  if (filePath.endsWith(".tsx")) return "tsx";
  if (filePath.endsWith(".lhproj")) return "lhproj";
  return "json";
}

function mimeForKind(kind: ExportFileKind): string {
  switch (kind) {
    case "html":
      return "text/html;charset=utf-8";
    case "css":
      return "text/css;charset=utf-8";
    case "tsx":
      return "text/tsx;charset=utf-8";
    case "json":
      return "application/json;charset=utf-8";
    case "lhproj":
      return "application/octet-stream";
  }
}

/**
 * Build the Deliver file list from the current document.
 * An asset or archive failure is reported as an error so the caller can keep
 * the last successful bundle instead of showing a partial package.
 */
export async function buildExportBundle(
  document: Document,
  session: Partial<Pick<ProjectStorageSession, "listAssets">>,
): Promise<BuildExportBundleResult> {
  try {
    const encoder = new TextEncoder();
    const html = exportHtml(document, {
      format: "html",
      width: 1440,
      includeTokens: true,
      includeComponents: true,
      prettyPrint: true,
    });
    const react = exportReact(document, {
      format: "react",
      width: 1440,
      includeTokens: true,
      includeComponents: true,
      prettyPrint: true,
    });
    const handoff = generateHandoffReport(document);
    const handoffText = serializeHandoff(handoff);

    const assets = typeof session.listAssets === "function" ? await session.listAssets() : null;
    if (assets && !assets.ok) {
      return {
        ok: false,
        error: `Nie udało się odczytać zasobów projektu: ${assets.error.message}`,
      };
    }
    const loadedAssets = assets && assets.ok ? assets.value.assets : [];
    const assetBytes: Record<string, Uint8Array> = {};
    const manifest: AssetManifest = { assets: {} };
    for (const asset of loadedAssets) {
      assetBytes[asset.sha256] = asset.bytes;
      manifest.assets[asset.sha256] = {
        sha256: asset.sha256,
        mime_type: asset.mimeType,
        byte_size: asset.byteSize,
        dimensions: { width: asset.width ?? 0, height: asset.height ?? 0 },
        license: asset.license ?? undefined,
        source: asset.source ?? undefined,
      };
    }
    const packed = await packArchive({ document, assets: assetBytes, manifest });
    if (!packed.ok || !packed.bytes || packed.bytes.byteLength === 0) {
      return {
        ok: false,
        error: `Nie udało się spakować archiwum .lhproj: ${packed.errors.join(", ") || "nieznany błąd"}`,
      };
    }
    const archiveBytes = new Uint8Array(packed.bytes.byteLength);
    archiveBytes.set(packed.bytes);

    const files: ExportFileEntry[] = [];
    for (const file of [...html.files, ...react.files]) {
      const kind = kindForPath(file.path);
      files.push({
        path: file.path,
        kind,
        mimeType: mimeForKind(kind),
        size: encoder.encode(file.content).byteLength,
        text: file.content,
      });
    }
    files.push({
      path: handoffFileName(document.manifest.document_id, document.manifest.revision),
      kind: "json",
      mimeType: mimeForKind("json"),
      size: encoder.encode(handoffText).byteLength,
      text: handoffText,
    });
    const safeTitle = document.manifest.title.replace(/[^a-z0-9]/gi, "_") || "project";
    files.push({
      path: `${safeTitle}.lhproj`,
      kind: "lhproj",
      mimeType: mimeForKind("lhproj"),
      size: archiveBytes.byteLength,
      bytes: archiveBytes,
    });

    const diagnostics: ExportDiagnosticEntry[] = [];
    const seen = new Set<string>();
    const addDiagnostic = (entry: ExportDiagnosticEntry) => {
      const key = `${entry.source}:${entry.ruleId}:${entry.nodeId ?? ""}:${entry.message}`;
      if (seen.has(key)) return;
      seen.add(key);
      diagnostics.push(entry);
    };
    for (const diagnostic of [...html.diagnostics, ...react.diagnostics]) {
      addDiagnostic({
        ruleId: diagnostic.ruleId,
        severity: diagnostic.severity,
        message: diagnostic.message,
        nodeId: diagnostic.nodeId?.value,
        source: "export",
      });
    }
    for (const finding of handoff.findings) {
      if (finding.source !== "quality") continue;
      addDiagnostic({
        ruleId: finding.ruleId,
        severity: finding.severity,
        message: finding.message,
        nodeId: finding.nodeId?.value,
        source: "handoff",
      });
    }

    return {
      ok: true,
      value: {
        documentTitle: document.manifest.title,
        revision: document.manifest.revision,
        generatedAt: handoff.generatedAt,
        handoffStatus: handoff.status,
        assetCount: loadedAssets.length,
        files,
        diagnostics,
      },
    };
  } catch (cause) {
    return {
      ok: false,
      error: `Nie udało się wygenerować eksportu: ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }
}
