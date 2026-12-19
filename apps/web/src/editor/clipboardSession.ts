// In-session clipboard fallback and denial-safe system clipboard wrappers.
// ED01 negative path: when the browser denies the system clipboard, the copy
// remains usable inside this session. No network access.
import type {
  ClipboardPayload,
  ClipboardStyle,
  SystemClipboardRawItem,
} from "@layouthero/core";

export interface SessionStructureClipboard {
  payload: ClipboardPayload;
  /** Asset bytes for assets referenced by the payload, when available in this tab. */
  asset_bytes: Record<string, Uint8Array>;
}

let sessionStructure: SessionStructureClipboard | null = null;
let sessionStyle: ClipboardStyle | null = null;

export function getSessionStructureClipboard(): SessionStructureClipboard | null {
  return sessionStructure;
}

export function setSessionStructureClipboard(value: SessionStructureClipboard | null): void {
  sessionStructure = value;
}

export function getSessionStyleClipboard(): ClipboardStyle | null {
  return sessionStyle;
}

export function setSessionStyleClipboard(value: ClipboardStyle | null): void {
  sessionStyle = value;
}

export function resetSessionClipboardForTests(): void {
  sessionStructure = null;
  sessionStyle = null;
}

/** Write text to the OS clipboard. Returns false instead of throwing on denial. */
export async function writeSystemClipboardText(text: string): Promise<boolean> {
  try {
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (!clipboard || typeof clipboard.writeText !== "function") return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Read text from the OS clipboard. Returns null instead of throwing on denial. */
export async function readSystemClipboardText(): Promise<string | null> {
  try {
    const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
    if (!clipboard || typeof clipboard.readText !== "function") return null;
    const text = await clipboard.readText();
    return typeof text === "string" ? text : null;
  } catch {
    return null;
  }
}

/**
 * Read text, bitmap and SVG items from the OS clipboard through the async
 * Clipboard API. Returns null when the API is missing or denied; callers then
 * fall back to the in-session clipboard.
 */
export async function readSystemClipboardItems(): Promise<SystemClipboardRawItem[] | null> {
  const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  if (!clipboard) return null;
  if (typeof clipboard.read === "function") {
    try {
      const items = await clipboard.read();
      const out: SystemClipboardRawItem[] = [];
      for (const item of items) {
        for (const type of item.types) {
          const blob = await item.getType(type);
          if (type === "text/plain") {
            const text = await blob.text();
            if (text.length > 0) out.push({ kind: "text", mime: "text/plain", text });
          } else if (type === "image/png" || type === "image/jpeg" || type === "image/svg+xml") {
            const bytes = new Uint8Array(await blob.arrayBuffer());
            if (bytes.byteLength > 0) out.push({ kind: "file", mime: type, bytes });
          }
        }
      }
      if (out.length > 0) return out;
    } catch {
      // Permission denied or API failure: try the text-only fallback below.
    }
  }
  if (typeof clipboard.readText === "function") {
    try {
      const text = await clipboard.readText();
      if (typeof text === "string" && text.length > 0) {
        return [{ kind: "text", mime: "text/plain", text }];
      }
    } catch {
      return null;
    }
  }
  return null;
}
