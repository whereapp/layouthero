export type OfflineCapability = "serviceWorker" | "caches" | "indexedDB";

export interface OfflineEnvironment {
  serviceWorker?: unknown;
  caches?: unknown;
  indexedDB?: unknown;
}

export interface OfflineSupport {
  supported: boolean;
  missing: OfflineCapability[];
  detail: string;
}

export const OFFLINE_REQUIREMENTS_MESSAGE =
  "Tryb offline wymaga pierwszego uruchomienia online w przeglądarce z service worker, Cache Storage i IndexedDB. " +
  "Po pierwszym poprawnym uruchomieniu powłoka, WASM, fonty systemowe i pliki lokalne zostają w pamięci cache.";

export const OFFLINE_READY_DETAIL =
  "Tryb offline jest dostępny po pierwszym uruchomieniu online.";

export function detectOfflineSupport(env?: OfflineEnvironment): OfflineSupport {
  const runtime =
    typeof globalThis !== "undefined" ? (globalThis as unknown as OfflineEnvironment & { navigator?: { serviceWorker?: unknown } }) : undefined;
  const source: OfflineEnvironment =
    env ??
    (runtime
      ? {
          serviceWorker: runtime.navigator?.serviceWorker,
          caches: runtime.caches,
          indexedDB: runtime.indexedDB,
        }
      : {});
  const missing: OfflineCapability[] = [];
  const serviceWorker = source.serviceWorker as { register?: unknown } | undefined;
  if (!serviceWorker || typeof serviceWorker.register !== "function") {
    missing.push("serviceWorker");
  }
  if (!source.caches || typeof (source.caches as { open?: unknown }).open !== "function") {
    missing.push("caches");
  }
  if (!source.indexedDB) {
    missing.push("indexedDB");
  }
  return {
    supported: missing.length === 0,
    missing,
    detail: missing.length === 0 ? OFFLINE_READY_DETAIL : OFFLINE_REQUIREMENTS_MESSAGE,
  };
}
