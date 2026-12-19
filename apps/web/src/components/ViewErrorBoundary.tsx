import * as React from "react";
import { readViewFault } from "./viewFaultInjection.ts";
import {
  clearViewFailures,
  recordViewFailure,
  VIEW_SAFE_MODE_THRESHOLD,
  type ViewScope,
} from "./viewSafeMode.ts";

export interface ViewErrorBoundaryProps {
  scope: ViewScope;
  label: string;
  children?: React.ReactNode;
  onDownloadRecovery?: () => Promise<boolean>;
  onSafeMode?: (scope: ViewScope) => void;
  onExitSafeMode?: () => void;
  resetKey?: string | number;
}

interface ViewErrorBoundaryState {
  error: Error | null;
  failureCount: number;
  safeMode: boolean;
  recoveryStatus: string | null;
  recoveryFailed: boolean;
}

export class ViewErrorBoundary extends React.Component<
  ViewErrorBoundaryProps,
  ViewErrorBoundaryState
> {
  state: ViewErrorBoundaryState = {
    error: null,
    failureCount: 0,
    safeMode: false,
    recoveryStatus: null,
    recoveryFailed: false,
  };

  static getDerivedStateFromError(error: Error): Partial<ViewErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error): void {
    const count = recordViewFailure(this.props.scope);
    const safeMode = count >= VIEW_SAFE_MODE_THRESHOLD;
    this.setState({ failureCount: count, safeMode });
    if (safeMode) {
      try {
        this.props.onSafeMode?.(this.props.scope);
      } catch {
        // Safe-mode notification must not break the fallback.
      }
    }
    void error;
  }

  componentDidUpdate(prevProps: ViewErrorBoundaryProps): void {
    if (
      prevProps.resetKey !== this.props.resetKey &&
      this.props.resetKey !== undefined &&
      this.state.error &&
      !this.state.safeMode
    ) {
      this.setState({ error: null });
    }
  }

  private retry = (): void => {
    this.setState({ error: null, recoveryStatus: null, recoveryFailed: false });
  };

  private clearAndRetry = (): void => {
    clearViewFailures(this.props.scope);
    try {
      if (typeof sessionStorage !== "undefined") {
        sessionStorage.removeItem("layouthero:view-fault");
      }
    } catch {
      // Ignore storage failures.
    }
    this.setState({
      error: null,
      failureCount: 0,
      safeMode: false,
      recoveryStatus: null,
      recoveryFailed: false,
    });
    this.props.onExitSafeMode?.();
  };

  private downloadRecovery = async (): Promise<void> => {
    const callback = this.props.onDownloadRecovery;
    if (!callback) return;
    try {
      const ok = await callback();
      this.setState({
        recoveryStatus: ok
          ? "Pobrano kopię odzyskiwania z bieżącego stanu edytora."
          : "Nie udało się pobrać kopii odzyskiwania.",
        recoveryFailed: !ok,
      });
    } catch {
      this.setState({
        recoveryStatus: "Nie udało się pobrać kopii odzyskiwania.",
        recoveryFailed: true,
      });
    }
  };

  render(): React.ReactNode {
    const { error, failureCount, safeMode, recoveryStatus, recoveryFailed } = this.state;
    if (!error) return this.props.children;
    const detail = error.message || "Nieznany błąd widoku.";
    return (
      <section
        className="lh-view-error"
        role="alert"
        data-testid={`view-error-${this.props.scope}`}
        data-safe-mode={safeMode ? "true" : "false"}
      >
        <h2>Widok „{this.props.label}” napotkał błąd.</h2>
        <p>
          {safeMode
            ? "Tryb bezpieczny: rozszerzone panele są wyłączone, a dokument i niezapisane zmiany pozostają w pamięci. Nie przeładowano karty, więc nie ma pętli restartów."
            : "Błąd został ograniczony do tego widoku. Dokument i niezapisane zmiany pozostają w edytorze poza uszkodzonym panelem."}
        </p>
        <p className="lh-view-error-detail">Szczegóły: {detail}</p>
        <p className="lh-view-error-count">
          Liczba awarii tego widoku w tej karcie: {failureCount}.
        </p>
        <div className="lh-view-error-actions">
          {this.props.onDownloadRecovery ? (
            <button
              type="button"
              className="lh-button lh-button--primary lh-button--compact"
              onClick={() => void this.downloadRecovery()}
            >
              Pobierz kopię odzyskiwania
            </button>
          ) : (
            <a className="lh-button lh-button--primary lh-button--compact" href="/projects">
              Przejdź do projektów i pobierz kopię odzyskiwania
            </a>
          )}
          <button
            type="button"
            className="lh-button lh-button--ghost lh-button--compact"
            onClick={safeMode ? this.clearAndRetry : this.retry}
          >
            {safeMode ? "Wyłącz tryb bezpieczny" : "Spróbuj ponownie"}
          </button>
        </div>
        {recoveryStatus ? (
          <p
            role={recoveryFailed ? "alert" : "status"}
            data-testid="view-recovery-status"
          >
            {recoveryStatus}
          </p>
        ) : null}
      </section>
    );
  }
}

export function ViewFaultProbe({ scope }: { scope: ViewScope }): null {
  if (readViewFault(scope)) {
    throw new Error(`Wstrzyknięta awaria widoku: ${scope}`);
  }
  return null;
}
