import * as React from "react";
import {
  storageCapabilityStore,
  type StorageCapabilityState,
  type StorageCapabilityStore,
} from "../storage/storageCapabilityStore.ts";
import {
  STORAGE_DENIED_MESSAGE,
  STORAGE_TEMP_MODE_NOTICE,
} from "../storage/compatibility.ts";

function useStoreState(store: StorageCapabilityStore): StorageCapabilityState {
  const subscribe = React.useCallback((listener: () => void) => store.subscribe(listener), [store]);
  const snapshot = React.useCallback(() => store.getState(), [store]);
  return React.useSyncExternalStore(subscribe, snapshot, snapshot);
}

export interface StorageCompatibilityBannerProps {
  store?: StorageCapabilityStore;
  reload?: () => void;
}

export const StorageCompatibilityBanner: React.FC<StorageCompatibilityBannerProps> = ({
  store = storageCapabilityStore,
  reload = () => window.location.reload(),
}) => {
  const state = useStoreState(store);
  if (!state.started) return null;
  if (state.temporaryMode) {
    return (
      <div className="lh-projects-banner lh-storage-banner" role="status" data-testid="temporary-mode-notice">
        <span>{STORAGE_TEMP_MODE_NOTICE}</span>
        <button
          type="button"
          className="lh-button lh-button--ghost lh-button--compact"
          onClick={() => {
            store.disableTemporaryMode();
            reload();
          }}
        >
          Wyłącz tryb tymczasowy
        </button>
      </div>
    );
  }
  const report = state.report;
  if (!report) return null;
  if (report.indexedDb === "denied" || report.indexedDb === "unavailable") {
    return (
      <div
        className="lh-projects-banner lh-banner--error lh-storage-banner"
        role="alert"
        data-testid="storage-unavailable"
      >
        <span>{STORAGE_DENIED_MESSAGE}</span>
        <button
          type="button"
          className="lh-button lh-button--primary lh-button--compact"
          onClick={() => {
            store.enableTemporaryMode();
            reload();
          }}
        >
          Włącz tryb tymczasowy
        </button>
      </div>
    );
  }
  if (report.warning) {
    return (
      <div
        className="lh-projects-banner lh-storage-banner"
        role={report.indexedDb === "restricted" ? "alert" : "status"}
        data-testid="storage-warning"
      >
        <span>{report.warning}</span>
        <span className="lh-storage-facts">{report.detail}</span>
      </div>
    );
  }
  return null;
};
