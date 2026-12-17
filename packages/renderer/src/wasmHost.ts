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

export interface RustWasmHost {
  projectPayload(payloadJson: string): RustWasmPayload;
  hitTest(x: number, y: number): RustHitResult;
  dispose(): void;
}

interface RawWasmExports {
  memory: WebAssembly.Memory;
  lh_alloc: (len: number) => number;
  lh_dealloc: (ptr: number, len: number) => void;
  lh_open: (inPtr: number, inLen: number, outPtr: number, outLen: number) => number;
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

  return {
    projectPayload(payloadJson: string): RustWasmPayload {
      ensureLive();
      const bytes = textEncoder.encode(payloadJson);
      const ptr = exports.lh_alloc(bytes.length) >>> 0;
      if (bytes.length > 0 && ptr === 0) {
        throw new Error("renderer allocation failed");
      }
      if (bytes.length > 0) {
        new Uint8Array(exports.memory.buffer, ptr, bytes.length).set(bytes);
      }
      try {
        return callJson<RustWasmPayload>(exports, exports.lh_open, [ptr, bytes.length]);
      } finally {
        if (ptr !== 0) {
          exports.lh_dealloc(ptr, bytes.length);
        }
      }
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
