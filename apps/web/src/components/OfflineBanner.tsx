import * as React from "react";
import { offlineRuntime } from "../offline/registerOffline.ts";
import type { OfflineRuntimeState } from "../offline/registerOffline.ts";

function subscribe(listener: () => void): () => void {
  return offlineRuntime.subscribe(listener);
}

function snapshot(): OfflineRuntimeState {
  return offlineRuntime.getState();
}

export function useOfflineRuntimeState(): OfflineRuntimeState {
  return React.useSyncExternalStore(subscribe, snapshot, snapshot);
}

export const OfflineBanner: React.FC = () => {
  const state = useOfflineRuntimeState();
  if (!state.started) return null;
  if (state.registration === "unsupported" || state.registration === "failed") {
    return (
      <div className="lh-projects-banner lh-offline-banner" role="status" data-testid="offline-requirements">
        <span>{state.support.detail}</span>
      </div>
    );
  }
  if (state.waitingVersion) {
    return (
      <div className="lh-projects-banner lh-offline-banner" role="status" data-testid="offline-update">
        <span>{state.notice}</span>
        <button
          type="button"
          className="lh-button lh-button--ghost lh-button--compact"
          onClick={() => offlineRuntime.requestUpdate()}
        >
          Zaktualizuj teraz
        </button>
      </div>
    );
  }
  if (!state.support.supported) {
    return (
      <div className="lh-projects-banner lh-offline-banner" role="status" data-testid="offline-requirements">
        <span>{state.support.detail}</span>
      </div>
    );
  }
  if (state.notice) {
    return (
      <div className="lh-projects-banner lh-offline-banner" role="status" data-testid="offline-notice">
        <span>{state.notice}</span>
      </div>
    );
  }
  return null;
};
