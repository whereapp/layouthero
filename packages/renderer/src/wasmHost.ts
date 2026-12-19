import type { ProjectedNode, RendererDiagnostic } from "./session.ts";

export interface RustWasmPayload {
  ok: boolean;
  error?: string;
  revision: number;
  width: number;
  height: number;
  layoutContentHash: string;
  nodes: ProjectedNode[];
  diagnostics: RendererDiagnostic[];
  pngBase64: string;
  rgbaBase64: string;
}

export interface RustHitResult {
  ok: boolean;
  error?: string;
  id: string | null;
}

/** A surface region refreshed by a dirty-rect update, in CSS px (PF07). */
export interface FrameDirtyRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Render-work counters returned by the interaction path (PF04/PF07/PF08). */
export interface FrameStats {
  mode: string;
  drawn: number;
  culled: number;
  pixelsRedrawn: number;
  fullRedraw: boolean;
  dirtyRects: FrameDirtyRect[];
}

/**
 * Interaction-path response (PF05). Pixels are described by `rgbaPtr`/`rgbaLen`
 * offsets into the exported WASM memory, owned by the session, instead of a
 * base64 string. Read them with {@link RustWasmHost.readRgba}.
 */
export interface RustFramePayload {
  ok: boolean;
  error?: string;
  revision: number;
  width: number;
  height: number;
  layoutContentHash: string;
  nodes: ProjectedNode[];
  diagnostics: RendererDiagnostic[];
  stats: FrameStats;
  rgbaPtr: number;
  rgbaLen: number;
}

export interface RustWasmHost {
  projectPayload(payloadJson: string): RustWasmPayload;
  /** Full interaction-path projection; returns a session-owned pixel buffer. */
  projectFrame(payloadJson: string): RustFramePayload;
  /** Rasterize a pending layout-only projection (`raster:false`). */
  rasterFrame(): RustFramePayload;
  /** Incremental revision + field diff upload (PF06). */
  patchFrame(payloadJson: string): RustFramePayload;
  /**
   * Fresh zero-copy view of the session-owned RGBA buffer. Always re-reads the
   * current memory buffer so a prior WASM memory growth cannot leave a detached
   * view (PF05 negative test). The view is borrowed until the next host call.
   */
  readRgba(ptr: number, len: number): Uint8Array;
  hitTest(x: number, y: number): RustHitResult;
  dispose(): void;
}

interface RawWasmExports {
  memory: WebAssembly.Memory;
  lh_alloc: (len: number) => number;
  lh_dealloc: (ptr: number, len: number) => void;
  lh_open: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  lh_project: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  lh_raster: (outPtr: number, outLen: number) => number;
  lh_patch: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
  lh_hit: (xBits: number, yBits: number, outPtr: number, outLen: number) => number;
  lh_dispose: () => void;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function toBufferSource(wasmBytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(wasmBytes.byteLength);
  copy.set(wasmBytes);
  return copy.buffer;
}

function readExports(instance: WebAssembly.Instance): RawWasmExports {
  const raw = instance.exports as Record<string, unknown>;
  if (
    !(raw.memory instanceof WebAssembly.Memory) ||
    typeof raw.lh_alloc !== "function" ||
    typeof raw.lh_dealloc !== "function" ||
    typeof raw.lh_open !== "function" ||
    typeof raw.lh_project !== "function" ||
    typeof raw.lh_raster !== "function" ||
    typeof raw.lh_hit !== "function" ||
    typeof raw.lh_dispose !== "function"
  ) {
    throw new Error("invalid LayoutHero renderer WASM exports");
  }
  return {
    memory: raw.memory,
    lh_alloc: raw.lh_alloc as RawWasmExports["lh_alloc"],
    lh_dealloc: raw.lh_dealloc as RawWasmExports["lh_dealloc"],
    lh_open: raw.lh_open as RawWasmExports["lh_open"],
    lh_project: raw.lh_project as RawWasmExports["lh_project"],
    lh_raster: raw.lh_raster as RawWasmExports["lh_raster"],
    lh_patch: (typeof raw.lh_patch === "function"
      ? raw.lh_patch
      : () => {
          throw new Error("renderer WASM artifact predates incremental patch (lh_patch)");
        }) as RawWasmExports["lh_patch"],
    lh_hit: raw.lh_hit as RawWasmExports["lh_hit"],
    lh_dispose: raw.lh_dispose as RawWasmExports["lh_dispose"],
  };
}

function readOut(exports: RawWasmExports, scratch: number): string {
  const view = new DataView(exports.memory.buffer);
  const ptr = view.getUint32(scratch, true);
  const len = view.getUint32(scratch + 4, true);
  try {
    if (ptr === 0 || len === 0) {
      throw new Error("renderer returned empty response");
    }
    const bytes = new Uint8Array(exports.memory.buffer, ptr, len).slice();
    return textDecoder.decode(bytes);
  } finally {
    if (ptr !== 0 && len !== 0) {
      exports.lh_dealloc(ptr, len);
    }
    exports.lh_dealloc(scratch, 8);
  }
}

function callJson<T extends { ok: boolean; error?: string }>(
  exports: RawWasmExports,
  fn: (...args: number[]) => number,
  args: number[],
): T {
  const scratch = exports.lh_alloc(8) >>> 0;
  if (scratch === 0) {
    throw new Error("renderer allocation failed");
  }
  let code: number;
  try {
    code = fn(...args, scratch, scratch + 4);
  } catch (error) {
    try {
      exports.lh_dealloc(scratch, 8);
    } catch {
      // Ignore secondary dealloc failure if the WASM instance trapped.
    }
    throw error;
  }
  const json = readOut(exports, scratch);
  const parsed = JSON.parse(json) as T;
  if (code !== 0 || parsed.ok === false) {
    throw new Error(parsed.error || "renderer call failed");
  }
  return parsed;
}

function floatPairToBits(x: number, y: number): [number, number] {
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat32(0, x, true);
  view.setFloat32(4, y, true);
  return [view.getUint32(0, true), view.getUint32(4, true)];
}

/**
 * Instantiate the browser- and Node-safe Rust projection WASM host directly
 * without relying on global scripts or Node-only APIs.
 */
export async function instantiateRustWasmHost(wasmBytes: Uint8Array): Promise<RustWasmHost> {
  if (!(wasmBytes instanceof Uint8Array) || wasmBytes.byteLength === 0) {
    throw new Error("wasmBytes must be a non-empty Uint8Array");
  }

  // lh-core's wasm target links getrandom/wasm-bindgen. The rectangle path does
  // not draw random ids; these stubs only satisfy the unused import table.
  const imports: WebAssembly.Imports = {
    __wbindgen_placeholder__: {
      __wbindgen_describe(): number {
        return 0;
      },
    },
    __wbindgen_externref_xform__: {
      __wbindgen_externref_statics_end(): void {},
      __wbindgen_externref_table_set_null(): void {},
      __wbindgen_externref_table_grow(): number {
        return 0;
      },
    },
  };

  const { instance } = await WebAssembly.instantiate(toBufferSource(wasmBytes), imports);
  const exports = readExports(instance);
  let disposed = false;

  function ensureLive(): void {
    if (disposed) {
      throw new Error("renderer session disposed");
    }
  }

  function callWithInput<T extends { ok: boolean; error?: string }>(
    fn: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number,
    payloadJson: string,
  ): T {
    const bytes = textEncoder.encode(payloadJson);
    const ptr = exports.lh_alloc(bytes.length) >>> 0;
    if (bytes.length > 0 && ptr === 0) {
      throw new Error("renderer allocation failed");
    }
    if (bytes.length > 0) {
      new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
    }
    try {
      return callJson<T>(exports, fn, [ptr, bytes.length]);
    } finally {
      if (ptr !== 0) {
        exports.lh_dealloc(ptr, bytes.length);
      }
    }
  }

  return {
    projectPayload(payloadJson: string): RustWasmPayload {
      ensureLive();
      return callWithInput<RustWasmPayload>(exports.lh_open, payloadJson);
    },
    projectFrame(payloadJson: string): RustFramePayload {
      ensureLive();
      return callWithInput<RustFramePayload>(exports.lh_project, payloadJson);
    },
    rasterFrame(): RustFramePayload {
      ensureLive();
      return callJson<RustFramePayload>(exports, exports.lh_raster, []);
    },
    patchFrame(payloadJson: string): RustFramePayload {
      ensureLive();
      return callWithInput<RustFramePayload>(exports.lh_patch, payloadJson);
    },
    readRgba(ptr: number, len: number): Uint8Array {
      ensureLive();
      if (len === 0) {
        return new Uint8Array(0);
      }
      // Always build a fresh view over the current memory buffer: a previous
      // WASM memory growth detaches older views (PF05 negative test).
      return new Uint8Array(exports.memory.buffer, ptr, len);
    },
    hitTest(x: number, y: number): RustHitResult {
      ensureLive();
      const [xBits, yBits] = floatPairToBits(x, y);
      return callJson<RustHitResult>(exports, exports.lh_hit, [xBits, yBits]);
    },
    dispose(): void {
      if (disposed) {
        return;
      }
      disposed = true;
      exports.lh_dispose();
    },
  };
}
