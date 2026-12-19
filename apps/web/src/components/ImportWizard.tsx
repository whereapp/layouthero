// Screen 6: Import wizard — M2-02.
// Pick file, parse in isolation, report unsupported features, confirm import.
// No document is created until explicit confirmation.

import * as React from "react";
import { Button } from "./Button";
import { Drawer } from "./Drawer";
import {
  sanitizeSvg,
  validateImage,
  MAX_ARCHIVE_BYTES,
  MAX_ASSET_BYTES,
} from "@layouthero/core";

export type ImportFileKind = "svg" | "png" | "jpeg" | "lhproj" | "unknown";

export interface ImportDiagnostic {
  kind: "error" | "warning" | "info";
  message: string;
}

interface ImportWizardProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (
    kind: ImportFileKind,
    data: Uint8Array,
    diagnostics: ImportDiagnostic[],
  ) => void;
}

const KIND_EXTENSIONS: Record<string, ImportFileKind> = {
  svg: "svg",
  png: "png",
  jpg: "jpeg",
  jpeg: "jpeg",
  lhproj: "lhproj",
};

function detectKind(fileName: string): ImportFileKind {
  const dot = fileName.lastIndexOf(".");
  if (dot === -1) return "unknown";
  const ext = fileName.slice(dot + 1).toLowerCase();
  return KIND_EXTENSIONS[ext] ?? "unknown";
}

export const ImportWizard: React.FC<ImportWizardProps> = ({
  isOpen,
  onClose,
  onImport,
}) => {
  const [file, setFile] = React.useState<File | null>(null);
  const [kind, setKind] = React.useState<ImportFileKind>("unknown");
  const [diagnostics, setDiagnostics] = React.useState<ImportDiagnostic[]>([]);
  const [data, setData] = React.useState<Uint8Array | null>(null);
  const [stage, setStage] = React.useState<"picking" | "confirming">("picking");
  const fileInputId = React.useId();

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null;
    if (!f) return;
    setFile(f);
    setDiagnostics([]);
    setStage("confirming");

    const detectedKind = detectKind(f.name);
    setKind(detectedKind);

    const ab = await f.arrayBuffer();
    const bytes = new Uint8Array(ab);
    setData(bytes);

    // Size cap check.
    const maxBytes = detectedKind === "lhproj" ? MAX_ARCHIVE_BYTES : MAX_ASSET_BYTES;
    if (bytes.length > maxBytes) {
      setDiagnostics([
        {
          kind: "error",
          message: `File too large (${bytes.length} bytes > ${maxBytes} bytes).`,
        },
      ]);
      return;
    }

    // Format-specific validation.
    if (detectedKind === "svg") {
      const text = new TextDecoder().decode(bytes);
      const isSvg = /<svg[\s>]/i.test(text);
      if (!isSvg) {
        setDiagnostics([
          { kind: "error", message: "Invalid SVG format: missing <svg> root element." },
        ]);
        return;
      }
      const sanitized = sanitizeSvg(text);
      if (sanitized.diagnostics.length > 0) {
        setDiagnostics(
          sanitized.diagnostics.map((d) => ({
            kind: d.severity === "unsupported" ? "error" : "warning",
            message: d.message,
          })),
        );
      }
    } else if (detectedKind === "png" || detectedKind === "jpeg") {
      const result = validateImage(bytes);
      if (!result.ok) {
        setDiagnostics(result.errors.map((e) => ({ kind: "error", message: e })));
      } else {
        setDiagnostics([
          {
            kind: "info",
            message: `Valid ${detectedKind.toUpperCase()} ${result.info?.width}x${result.info?.height}, ${result.info?.byte_size} bytes.`,
          },
        ]);
      }
    } else if (detectedKind === "lhproj") {
      setDiagnostics([
        {
          kind: "info",
          message: ".lhproj archive detected. Contents will be verified on import.",
        },
      ]);
    } else {
      setDiagnostics([{ kind: "error", message: "Unsupported file format." }]);
    }
  };

  const confirmImport = () => {
    if (!file || !data) return;
    onImport(kind, data, diagnostics);
    onClose();
  };

  const reset = () => {
    setFile(null);
    setKind("unknown");
    setDiagnostics([]);
    setData(null);
    setStage("picking");
  };

  if (!isOpen) return null;

  const hasErrors = diagnostics.some((d) => d.kind === "error");

  return (
    <Drawer isOpen={isOpen} onClose={onClose} title="Import file">
      <div style={{ display: "flex", flexDirection: "column", gap: 16, width: "100%", maxWidth: "100%" }}>
        {stage === "picking" && (
          <>
            <label htmlFor={fileInputId} style={{ fontSize: 14, color: "var(--muted)" }}>
              Choose an SVG, PNG, JPEG, or .lhproj archive to import.
            </label>
            <input
              id={fileInputId}
              type="file"
              accept=".svg,.png,.jpg,.jpeg,.lhproj"
              onChange={handleFile}
              style={{ fontSize: 13, color: "var(--text)" }}
            />
          </>
        )}

        {stage === "confirming" && (
          <>
            <h3 style={{ margin: 0, fontSize: 16, color: "var(--text)" }}>{kind.toUpperCase()}</h3>
            {diagnostics.map((d, i) => (
              <div
                key={i}
                role={d.kind === "error" ? "alert" : "status"}
                style={{
                  padding: 8,
                  borderRadius: 6,
                  background:
                    d.kind === "error"
                      ? "rgba(179, 62, 71, 0.1)"
                      : d.kind === "warning"
                      ? "rgba(148, 83, 15, 0.1)"
                      : "rgba(8, 119, 91, 0.1)",
                  border: `1px solid ${
                    d.kind === "error"
                      ? "var(--danger)"
                      : d.kind === "warning"
                      ? "var(--warning)"
                      : "var(--success)"
                  }`,
                  color: "var(--text)",
                  fontSize: 13,
                }}
              >
                {d.message}
              </div>
            ))}
            {hasErrors ? (
              <p style={{ fontSize: 12, color: "var(--danger)" }}>
                Cannot import: errors must be resolved before confirmation.
              </p>
            ) : null}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
              <Button variant="ghost" size="compact" onClick={reset}>
                Choose another file
              </Button>
              <Button
                variant="primary"
                size="compact"
                disabled={hasErrors}
                onClick={confirmImport}
              >
                Confirm import
              </Button>
            </div>
          </>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
          <Button variant="ghost" size="compact" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </Drawer>
  );
};
