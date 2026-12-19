// Screen 25: Asset browser — M2-02.
// Search assets, preview license and dimensions, place selection.
// Placed node references stable asset ID and license metadata.

import * as React from "react";
import { Button } from "./Button";
import { Drawer } from "./Drawer";

export interface Asset {
  id: string;
  sha256: string;
  mime_type: string;
  byte_size: number;
  width?: number;
  height?: number;
  license?: string;
  source?: string;
  url: string; // data URL or blob URL for preview
}

interface AssetPanelProps {
  isOpen: boolean;
  onClose: () => void;
  assets: Asset[];
  onPlace: (asset: Asset) => void;
  onImport: () => void;
  onRemove: (sha256: string) => void;
}

export const AssetPanel: React.FC<AssetPanelProps> = ({
  isOpen,
  onClose,
  assets,
  onPlace,
  onImport,
  onRemove,
}) => {
  const [search, setSearch] = React.useState("");
  const [view, setView] = React.useState<"grid" | "list">("grid");

  const filtered = assets.filter(
    (a) =>
      !search ||
      a.id.toLowerCase().includes(search.toLowerCase()) ||
      (a.license ?? "").toLowerCase().includes(search.toLowerCase()) ||
      a.sha256.toLowerCase().includes(search.toLowerCase()),
  );

  if (!isOpen) return null;

  return (
    <Drawer isOpen={isOpen} onClose={onClose} title="Asset browser">
      <div style={{ display: "flex", flexDirection: "column", height: "100%", gap: 12 }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input
            type="text"
            aria-label="Search assets"
            placeholder="Search assets…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{
              flex: 1,
              padding: "6px 10px",
              border: "1px solid var(--line)",
              borderRadius: "var(--radius-control)",
              background: "var(--panel)",
              color: "var(--text)",
              fontSize: 13,
            }}
          />
          <Button variant="ghost" size="compact" onClick={onImport}>
            Import asset
          </Button>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <Button
            variant={view === "grid" ? "primary" : "ghost"}
            size="compact"
            aria-pressed={view === "grid"}
            onClick={() => setView("grid")}
          >
            Grid
          </Button>
          <Button
            variant={view === "list" ? "primary" : "ghost"}
            size="compact"
            aria-pressed={view === "list"}
            onClick={() => setView("list")}
          >
            List
          </Button>
        </div>

        {filtered.length === 0 ? (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "var(--muted)", padding: 24 }}>
            <p>No assets found.</p>
            {search ? <p style={{ fontSize: 12, marginTop: 4 }}>Try adjusting your search.</p> : null}
            <Button variant="ghost" size="compact" onClick={onImport} style={{ marginTop: 12 }}>
              Import asset
            </Button>
          </div>
        ) : view === "grid" ? (
          <div style={{ flex: 1, overflow: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(140px, 1fr))", gap: 12, padding: 4 }}>
            {filtered.map((asset) => (
              <div
                key={asset.sha256}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  padding: 10,
                  background: "var(--panel)",
                  border: "1px solid var(--line)",
                  borderRadius: "var(--radius-card)",
                }}
              >
                <div
                  style={{
                    aspectRatio: 1,
                    background: "var(--canvas)",
                    borderRadius: "var(--radius-control)",
                    overflow: "hidden",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {asset.mime_type.startsWith("image/") ? (
                    <img
                      src={asset.url}
                      alt=""
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  ) : (
                    <span style={{ fontSize: 24, color: "var(--muted)" }}>
                      {iconForMime(asset.mime_type)}
                    </span>
                  )}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {asset.id}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>
                    {asset.mime_type} • {formatBytes(asset.byte_size)}
                  </div>
                  {asset.width && asset.height && (
                    <div style={{ fontSize: 11, color: "var(--muted)" }}>
                      {asset.width}×{asset.height}
                    </div>
                  )}
                  {asset.license && (
                    <div style={{ fontSize: 11, color: "var(--accent)" }}>
                      {asset.license}
                    </div>
                  )}
                </div>
                <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
                  <Button
                    variant="ghost"
                    size="compact"
                    onClick={() => onPlace(asset)}
                    style={{ flex: 1 }}
                  >
                    Place
                  </Button>
                  <Button
                    variant="danger"
                    size="compact"
                    onClick={() => onRemove(asset.sha256)}
                  >
                    Remove
                  </Button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div style={{ flex: 1, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--line)" }}>
                  <th style={{ textAlign: "left", padding: 6, color: "var(--muted)" }}>ID</th>
                  <th style={{ textAlign: "left", padding: 6, color: "var(--muted)" }}>Type</th>
                  <th style={{ textAlign: "left", padding: 6, color: "var(--muted)" }}>Size</th>
                  <th style={{ textAlign: "left", padding: 6, color: "var(--muted)" }}>Dimensions</th>
                  <th style={{ textAlign: "left", padding: 6, color: "var(--muted)" }}>License</th>
                  <th style={{ textAlign: "right", padding: 6, color: "var(--muted)" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((asset) => (
                  <tr
                    key={asset.sha256}
                    style={{ borderBottom: "1px solid var(--line)" }}
                  >
                    <td style={{ padding: 6, color: "var(--text)" }}>{asset.id}</td>
                    <td style={{ padding: 6, color: "var(--muted)" }}>{asset.mime_type}</td>
                    <td style={{ padding: 6, color: "var(--muted)" }}>{formatBytes(asset.byte_size)}</td>
                    <td style={{ padding: 6, color: "var(--muted)" }}>
                      {asset.width && asset.height ? `${asset.width}×${asset.height}` : "—"}
                    </td>
                    <td style={{ padding: 6, color: "var(--muted)" }}>{asset.license ?? "—"}</td>
                    <td style={{ padding: 6, textAlign: "right", whiteSpace: "nowrap" }}>
                      <div style={{ display: "inline-flex", gap: 6 }}>
                        <Button
                          variant="ghost"
                          size="compact"
                          onClick={() => onPlace(asset)}
                        >
                          Place
                        </Button>
                        <Button
                          variant="danger"
                          size="compact"
                          onClick={() => onRemove(asset.sha256)}
                        >
                          Remove
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 8 }}>
          <Button variant="ghost" size="compact" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Drawer>
  );
};

function iconForMime(mime: string): string {
  if (mime === "image/svg+xml") return "⟠";
  if (mime === "image/png") return "🖼";
  if (mime === "image/jpeg") return "🖼";
  return "📄";
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
