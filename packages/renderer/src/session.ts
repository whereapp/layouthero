import { toJson, type Document } from "@layouthero/core";
import {
  instantiateRustWasmHost,
  type FrameStats,
  type RustFramePayload,
  type RustWasmHost,
  type RustWasmPayload,
} from "./wasmHost.ts";

export const GEOMETRY_TOLERANCE_CSS_PX = 0.5;

export interface ProjectedNode {
  id: string;
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  painted: boolean;
}

export interface RendererDiagnostic {
  code: string;
  nodeId: string | null;
  message: string;
}

export interface RendererScene {
  revision: number;
  width: number;
  height: number;
  layoutContentHash: string;
  nodes: ProjectedNode[];
  diagnostics: RendererDiagnostic[];
  png: Uint8Array;
  rgba: Uint8Array;
}

/**
 * Interaction-path scene (PF05). `rgba` is a zero-copy view borrowed from the
 * session-owned WASM buffer and is only valid until the next renderer call;
 * `png` is empty because the interaction path does not encode PNG. Copy `rgba`
 * (e.g. `rgba.slice()`) if you need to retain it across calls.
 */
export interface RendererFrameScene extends RendererScene {
  stats: FrameStats;
}

export interface FrameOptions {
  profile?: "rectangles" | "shapes";
  /** When false, build the display list but defer rasterization (PF04). */
  raster?: boolean;
}

/** A single node field diff sent instead of the full document (PF06). */
export interface NodeFieldChange {
  id: string;
  fields: Record<string, unknown>;
}

export interface PatchRequest {
  baseRevision: number;
  revision: number;
  width: number;
  height: number;
  profile?: "rectangles" | "shapes";
  changes: NodeFieldChange[];
}

export interface RustRenderer {
  project(document: Document, width: number, height: number): RendererScene;
  projectWire(wireJson: string, width: number, height: number): RendererScene;
  /** M1-09 ellipse and pinned-font text. Rectangle calls stay on `project`. */
  projectShapes(document: Document, width: number, height: number): RendererScene;
  projectShapesWire(wireJson: string, width: number, height: number): RendererScene;
  /** Interaction-path projection returning a session-owned pixel buffer (PF05). */
  projectFrame?(
    document: Document,
    width: number,
    height: number,
    options?: FrameOptions,
  ): RendererFrameScene;
  projectFrameWire?(
    wireJson: string,
    width: number,
    height: number,
    options?: FrameOptions,
  ): RendererFrameScene;
  /** Rasterize a pending layout-only projection (PF04). */
  rasterFrame?(): RendererFrameScene;
  /** Incremental revision + field diff upload (PF06). */
  patchFrame?(request: PatchRequest): RendererFrameScene;
  hitTest(x: number, y: number): string | null;
  dispose(): void;
}

export interface RustRendererOptions {
  instantiateHost?: (wasmBytes: Uint8Array) => Promise<RustWasmHost>;
}

/**
 * Open a Rust-backed projection session from `lh_adapter.wasm` bytes.
 * Works identically in Node and browser environments with no global scripts or Node Buffer.
 */
export async function openRustRenderer(
  wasmBytes: Uint8Array,
  options?: RustRendererOptions,
): Promise<RustRenderer> {
  const instantiate = options?.instantiateHost ?? instantiateRustWasmHost;
  const host = await instantiate(wasmBytes);
  let disposed = false;

  function ensureLive(): void {
    if (disposed) {
      throw new Error("renderer session disposed");
    }
  }

  function remember(payload: RustWasmPayload): RendererScene {
    return {
      revision: payload.revision,
      width: payload.width,
      height: payload.height,
      layoutContentHash: payload.layoutContentHash,
      nodes: payload.nodes,
      diagnostics: payload.diagnostics,
      png: decodeBase64(payload.pngBase64),
      rgba: decodeBase64(payload.rgbaBase64),
    };
  }

  function projectWire(
    wireJson: string,
    width: number,
    height: number,
    profile: "rectangles" | "shapes" = "rectangles",
  ): RendererScene {
    ensureLive();
    if (!Number.isFinite(width) || !Number.isFinite(height)) {
      throw new Error("invalid viewport: non-finite size");
    }
    const payload: {
      document: unknown;
      width: number;
      height: number;
      profile?: "shapes";
    } = {
      document: JSON.parse(wireJson) as unknown,
      width,
      height,
    };
    if (profile === "shapes") {
      payload.profile = "shapes";
    }
    return remember(host.projectPayload(JSON.stringify(payload)));
  }

  function projectDocument(
    document: Document,
    width: number,
    height: number,
    profile: "rectangles" | "shapes",
  ): RendererScene {
    ensureLive();
    const before = toJson(document);
    const projected = projectWire(before, width, height, profile);
    if (toJson(document) !== before) {
      throw new Error("renderer mutated the canonical document");
    }
    return projected;
  }

  function rememberFrame(payload: RustFramePayload): RendererFrameScene {
    return {
      revision: payload.revision,
      width: payload.width,
      height: payload.height,
      layoutContentHash: payload.layoutContentHash,
      nodes: payload.nodes,
      diagnostics: payload.diagnostics,
      png: new Uint8Array(0),
      rgba: host.readRgba(payload.rgbaPtr, payload.rgbaLen),
      stats: payload.stats,
    };
  }

  function projectFrameWire(
    wireJson: string,
    width: number,
    height: number,
    options?: FrameOptions,
  ): RendererFrameScene {
    ensureLive();
    if (!Number.isFinite(width) || !Number.isFinite(height)) {
      throw new Error("invalid viewport: non-finite size");
    }
    const payload: {
      document: unknown;
      width: number;
      height: number;
      profile?: "shapes";
      raster?: boolean;
    } = {
      document: JSON.parse(wireJson) as unknown,
      width,
      height,
    };
    if (options?.profile === "shapes") {
      payload.profile = "shapes";
    }
    if (options?.raster === false) {
      payload.raster = false;
    }
    return rememberFrame(host.projectFrame(JSON.stringify(payload)));
  }

  return {
    project(document, width, height) {
      return projectDocument(document, width, height, "rectangles");
    },
    projectWire(wireJson, width, height) {
      return projectWire(wireJson, width, height, "rectangles");
    },
    projectShapes(document, width, height) {
      return projectDocument(document, width, height, "shapes");
    },
    projectShapesWire(wireJson, width, height) {
      return projectWire(wireJson, width, height, "shapes");
    },
    projectFrame(document, width, height, options) {
      ensureLive();
      const before = toJson(document);
      const projected = projectFrameWire(before, width, height, options);
      if (toJson(document) !== before) {
        throw new Error("renderer mutated the canonical document");
      }
      return projected;
    },
    projectFrameWire(wireJson, width, height, options) {
      return projectFrameWire(wireJson, width, height, options);
    },
    rasterFrame() {
      ensureLive();
      return rememberFrame(host.rasterFrame());
    },
    patchFrame(request) {
      ensureLive();
      if (!Number.isFinite(request.width) || !Number.isFinite(request.height)) {
        throw new Error("invalid viewport: non-finite size");
      }
      return rememberFrame(host.patchFrame(JSON.stringify(request)));
    },
    hitTest(x, y) {
      ensureLive();
      return host.hitTest(x, y).id;
    },
    dispose() {
      if (disposed) {
        return;
      }
      disposed = true;
      host.dispose();
    },
  };
}

const BASE64_LOOKUP = buildBase64Lookup();

function buildBase64Lookup(): Int16Array {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const table = new Int16Array(256).fill(-1);
  for (let i = 0; i < alphabet.length; i += 1) {
    table[alphabet.charCodeAt(i)] = i;
  }
  return table;
}

export function decodeBase64(value: string): Uint8Array {
  if (value.length === 0) {
    return new Uint8Array(0);
  }
  if (typeof globalThis.atob === "function") {
    const binary = globalThis.atob(value);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return decodeBase64Pure(value);
}

function decodeBase64Pure(value: string): Uint8Array {
  if (value.length % 4 !== 0) {
    throw new Error("invalid base64 length");
  }
  let padding = 0;
  if (value.endsWith("==")) {
    padding = 2;
  } else if (value.endsWith("=")) {
    padding = 1;
  }
  const outputLength = (value.length / 4) * 3 - padding;
  const out = new Uint8Array(outputLength);
  let outOffset = 0;
  for (let i = 0; i < value.length; i += 4) {
    const c0 = value.charCodeAt(i);
    const c1 = value.charCodeAt(i + 1);
    const c2 = value.charCodeAt(i + 2);
    const c3 = value.charCodeAt(i + 3);
    const v0 = c0 < 256 ? BASE64_LOOKUP[c0] : -1;
    const v1 = c1 < 256 ? BASE64_LOOKUP[c1] : -1;
    const v2 = c2 === 61 ? 0 : c2 < 256 ? BASE64_LOOKUP[c2] : -1;
    const v3 = c3 === 61 ? 0 : c3 < 256 ? BASE64_LOOKUP[c3] : -1;
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) {
      throw new Error("invalid base64 character");
    }
    const triple = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[outOffset++] = (triple >>> 16) & 0xff;
    if (c2 !== 61) {
      out[outOffset++] = (triple >>> 8) & 0xff;
    }
    if (c3 !== 61) {
      out[outOffset++] = triple & 0xff;
    }
  }
  return out;
}
