import { openRustRenderer, type RustRenderer } from "@layouthero/renderer";
import { readAppVersion, versionedAssetUrl } from "../offline/version.ts";

export const WASM_ASSET_PATH = "/lh_adapter.wasm";

export function wasmMissingDiagnostic(status: number | null): string {
  const reason = status === null ? "the request failed" : `HTTP ${status}`;
  return (
    `Rust renderer WASM is unavailable (${reason}). ` +
    "Build lh-adapter for wasm32-unknown-unknown. " +
    "Vite serves target/wasm32-unknown-unknown/release/lh_adapter.wasm at /lh_adapter.wasm when that file exists. " +
    "apps/web/scripts/copy-wasm.mjs copies the same artifact into the ignored dist directory."
  );
}

export function assertWasmBytes(bytes: Uint8Array): void {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 8) {
    throw new Error(`${wasmMissingDiagnostic(null)} The artifact is empty or truncated.`);
  }
  const magic = bytes[0] === 0 && bytes[1] === 0x61 && bytes[2] === 0x73 && bytes[3] === 0x6d;
  if (!magic) {
    throw new Error("Renderer artifact is not a WebAssembly module (missing \\0asm header).");
  }
}

export async function openCanvasRenderer(bytes: Uint8Array): Promise<RustRenderer> {
  assertWasmBytes(bytes);
  return openRustRenderer(bytes);
}

export async function loadCanvasRenderer(signal?: AbortSignal): Promise<RustRenderer> {
  let response: Response;
  try {
    response = await fetch(versionedAssetUrl(WASM_ASSET_PATH, readAppVersion()), { signal });
  } catch (error) {
    if (signal?.aborted) throw error;
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`${wasmMissingDiagnostic(null)} ${detail}`);
  }
  if (!response.ok) {
    throw new Error(wasmMissingDiagnostic(response.status));
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  return openCanvasRenderer(bytes);
}
