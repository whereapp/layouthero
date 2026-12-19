export interface StorageEstimateSource {
  estimate(): Promise<{ usage?: number; quota?: number }>;
}

export type StorageEstimateSnapshot =
  | { status: "loading" }
  | { status: "available"; usageBytes: number | null; quotaBytes: number | null }
  | { status: "unavailable" };

function byteCount(value: unknown, requirePositive = false): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  if (requirePositive && value === 0) return null;
  return value;
}

export async function readStorageEstimate(
  source?: StorageEstimateSource | null,
): Promise<StorageEstimateSnapshot> {
  let target: StorageEstimateSource | null | undefined = source;
  if (target === undefined) {
    try {
      target = typeof navigator !== "undefined"
        ? (navigator.storage as StorageEstimateSource | undefined) ?? null
        : null;
    } catch {
      target = null;
    }
  }
  if (!target || typeof target.estimate !== "function") {
    return { status: "unavailable" };
  }
  try {
    const estimate = await target.estimate();
    const usageBytes = byteCount(estimate?.usage);
    const quotaBytes = byteCount(estimate?.quota, true);
    if (usageBytes === null && quotaBytes === null) {
      return { status: "unavailable" };
    }
    return { status: "available", usageBytes, quotaBytes };
  } catch {
    return { status: "unavailable" };
  }
}

export function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "nieznane";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = -1;
  do {
    value /= 1024;
    unitIndex += 1;
  } while (value >= 1024 && unitIndex < units.length - 1);
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  const rounded = Number(value.toFixed(digits));
  return `${String(rounded).replace(".", ",")} ${units[unitIndex]}`;
}

export function storageEstimateText(snapshot: StorageEstimateSnapshot): string {
  if (snapshot.status === "loading") return "Sprawdzam szacowane użycie magazynu…";
  if (snapshot.status === "unavailable") {
    return "Szacowane użycie magazynu jest niedostępne w tej przeglądarce.";
  }
  const { usageBytes, quotaBytes } = snapshot;
  if (usageBytes !== null && quotaBytes !== null) {
    const ratio = usageBytes / quotaBytes;
    const percent = ratio > 0 && ratio < 0.01 ? "<1" : String(Math.round(ratio * 100));
    return `Szacowane użycie magazynu: ${formatStorageBytes(usageBytes)} z ${formatStorageBytes(quotaBytes)} (${percent}%).`;
  }
  if (usageBytes !== null) {
    return `Szacowane użycie magazynu: ${formatStorageBytes(usageBytes)}. Limit magazynu jest nieznany.`;
  }
  return `Szacowany limit magazynu: ${formatStorageBytes(quotaBytes!)}. Użycie jest nieznane.`;
}
