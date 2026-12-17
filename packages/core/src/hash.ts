// SHA-256 hashing — M2-02.
// Uses Web Crypto API (available in browsers and Node.js >= 20).

export async function sha256Hex(data: Uint8Array | string): Promise<string> {
  const input = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const view = new Uint8Array(new ArrayBuffer(input.byteLength));
  view.set(input);
  const digest = await crypto.subtle.digest("SHA-256", view);
  const bytes = Array.from(new Uint8Array(digest));
  return bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function sha256HexSync(): never {
  // Synchronous digest is not available in Web Crypto; use sha256Hex (async).
  throw new Error("sha256HexSync is not available; use sha256Hex (async).");
}
