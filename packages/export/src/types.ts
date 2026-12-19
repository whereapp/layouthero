// Export types — M4-02.
// HTML/CSS and React export from LayoutHero Document model.
import type { Document, Id } from "@layouthero/core";

export type ExportFormat = "html" | "react";

export type ExportTarget = "web" | "react-native";

export interface ExportOptions {
  format: ExportFormat;
  target?: ExportTarget;
  width?: number; // viewport width for responsive export
  includeTokens?: boolean;
  includeComponents?: boolean;
  prettyPrint?: boolean;
}

export interface ExportDiagnostic {
  ruleId: string;
  severity: "error" | "warning" | "info";
  nodeId?: Id;
  message: string;
  suggestion?: string;
}

export interface ExportProvenance {
  assetRef: string;
  nodeIds: string[];
  source: "document.asset_ref";
}

export interface ExportResult {
  format: ExportFormat;
  revision: number;
  documentId: Id;
  files: Array<{ path: string; content: string }>;
  diagnostics: ExportDiagnostic[];
  provenance: ExportProvenance[];
  supported: boolean;
  generatedAt: string;
}

export interface ExportContext {
  document: Document;
  options: ExportOptions;
  tokenMap: Map<Id, string>; // tokenId -> css variable name
  componentMap: Map<Id, string>; // componentId -> class name
  diagnostics: ExportDiagnostic[];
}

export const SUPPORTED_NODE_KINDS = new Set(["frame", "group", "rect", "ellipse", "text", "image", "instance"]);
export const SUPPORTED_LAYOUT_KINDS = new Set(["none", "row", "column"]);

export function isSupportedKind(kind: string): boolean {
  return SUPPORTED_NODE_KINDS.has(kind);
}

export function isSupportedLayout(kind: string): boolean {
  return SUPPORTED_LAYOUT_KINDS.has(kind);
}
