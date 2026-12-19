export type IndexedDbState = "available" | "denied" | "unavailable" | "restricted";

export interface StorageCapabilityReport {
  checkedAt: string;
  indexedDb: IndexedDbState;
  persisted: boolean | null;
  durable: boolean | null;
  temporaryModeAvailable: boolean;
  warning: string | null;
  detail: string;
}

export const STORAGE_DURABILITY_WARNING =
  "Przeglądarka nie potwierdza trwałego magazynu (persistent storage). Projekt jest zapisywany lokalnie w IndexedDB, " +
  "ale po restarcie lub przy braku miejsca system może usunąć dane. Pobierz kopię odzyskiwania lub .lhproj przed edycją.";

export const STORAGE_RESTRICTED_WARNING =
  "Zapis do IndexedDB jest ograniczony (np. limit miejsca). Edycja działa w pamięci, ale zapis może się nie udać — pobierz kopię przed edycją.";

export const STORAGE_DENIED_MESSAGE =
  "IndexedDB jest zablokowany lub niedostępny w tej przeglądarce. Możesz świadomie pracować w trybie tymczasowym: " +
  "projekt i zmiany zostaną tylko w pamięci tej karty i znikną po jej zamknięciu.";

export const STORAGE_TEMP_MODE_NOTICE =
  "Tryb tymczasowy: projekty i zmiany istnieją tylko w pamięci tej karty. Nie zostaną zapisane po zamknięciu ani nie przetrwają restartu. " +
  "Pobierz kopię .lhproj lub odzyskiwania przed zamknięciem.";

export function classifyIndexedDbError(error: unknown): IndexedDbState {
  const name =
    error && typeof error === "object" && "name" in error ? String((error as { name?: unknown }).name ?? "") : "";
  const message =
    error instanceof Error
      ? error.message
      : error && typeof error === "object" && "message" in error
        ? String((error as { message?: unknown }).message ?? "")
        : String(error ?? "");
  if (/QuotaExceeded|Quota/i.test(name) || /quota|limit miejsca/i.test(message)) {
    return "restricted";
  }
  if (
    /SecurityError|NotAllowedError|InvalidStateError|denied/i.test(name) ||
    /denied|zabronion|security/i.test(message)
  ) {
    return "denied";
  }
  return "unavailable";
}

export interface StorageProbeEnvironment {
  indexedDB?: IDBFactory | null;
  persisted?: (() => Promise<boolean>) | null;
  now?: () => string;
  timeoutMs?: number;
}

function defaultEnvironment(): StorageProbeEnvironment {
  const runtime =
    typeof globalThis !== "undefined"
      ? (globalThis as unknown as {
          indexedDB?: IDBFactory;
          navigator?: { storage?: { persisted?: () => Promise<boolean> } };
        })
      : undefined;
  return {
    indexedDB: runtime?.indexedDB ?? null,
    persisted:
      runtime?.navigator?.storage && typeof runtime.navigator.storage.persisted === "function"
        ? runtime.navigator.storage.persisted.bind(runtime.navigator.storage)
        : null,
  };
}

function probeIndexedDb(factory: IDBFactory, timeoutMs: number): Promise<IndexedDbState> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (state: IndexedDbState) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(state);
    };
    const timer = setTimeout(() => finish("unavailable"), timeoutMs);
    const dbName = `layouthero-storage-probe-${Math.random().toString(36).slice(2)}`;
    let request: IDBOpenDBRequest;
    try {
      request = factory.open(dbName, 1);
    } catch (error) {
      finish(classifyIndexedDbError(error));
      return;
    }
    request.onupgradeneeded = () => {
      try {
        if (!request.result.objectStoreNames.contains("probe")) {
          request.result.createObjectStore("probe", { keyPath: "key" });
        }
      } catch (error) {
        finish(classifyIndexedDbError(error));
      }
    };
    request.onerror = () => finish(classifyIndexedDbError(request.error ?? new Error("IndexedDB open failed")));
    request.onblocked = () => finish("denied");
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction("probe", "readwrite");
        tx.objectStore("probe").put({ key: "write-check", value: "ok" });
        const cleanupProbe = () => {
          try {
            db.close();
          } catch {
            // Ignore close errors during cleanup.
          }
          try {
            factory.deleteDatabase(dbName);
          } catch {
            // Probe cleanup is best-effort.
          }
        };
        tx.oncomplete = () => {
          cleanupProbe();
          finish("available");
        };
        tx.onerror = () => {
          cleanupProbe();
          finish(classifyIndexedDbError(tx.error ?? new Error("IndexedDB write failed")));
        };
        tx.onabort = () => {
          cleanupProbe();
          finish(classifyIndexedDbError(tx.error ?? new Error("IndexedDB write aborted")));
        };
      } catch (error) {
        try {
          db.close();
        } catch {
          // Ignore close errors during cleanup.
        }
        finish(classifyIndexedDbError(error));
      }
    };
  });
}

export async function probeStorageCapabilities(
  env?: StorageProbeEnvironment,
): Promise<StorageCapabilityReport> {
  const source = env ?? defaultEnvironment();
  const checkedAt = source.now ? source.now() : new Date().toISOString();
  let indexedDb: IndexedDbState;
  if (!source.indexedDB) {
    indexedDb = "unavailable";
  } else {
    indexedDb = await probeIndexedDb(source.indexedDB, source.timeoutMs ?? 2000);
  }
  let persisted: boolean | null = null;
  if (source.persisted) {
    try {
      persisted = (await source.persisted()) === true;
    } catch {
      persisted = null;
    }
  }
  const durable = persisted === null ? null : persisted;
  const temporaryModeAvailable = indexedDb === "denied" || indexedDb === "unavailable";
  let warning: string | null = null;
  if (temporaryModeAvailable) {
    warning = STORAGE_DENIED_MESSAGE;
  } else if (indexedDb === "restricted") {
    warning = STORAGE_RESTRICTED_WARNING;
  } else if (durable !== true) {
    warning = STORAGE_DURABILITY_WARNING;
  }
  const detail =
    `IndexedDB: ${indexedDb}; trwały magazyn (persisted): ${
      persisted === null ? "nieznany" : persisted ? "tak" : "nie"
    }; tryb tymczasowy: ${temporaryModeAvailable ? "dostępny" : "niedostępny"}.`;
  return {
    checkedAt,
    indexedDb,
    persisted,
    durable,
    temporaryModeAvailable,
    warning,
    detail,
  };
}
