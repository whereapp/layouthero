import type { ViewScope } from "./viewSafeMode.ts";

/**
 * Deterministic fault injection for RS16 evidence and tests.
 * Nothing throws unless a tab explicitly sets this sessionStorage key.
 */
export const VIEW_FAULT_STORAGE_KEY = "layouthero:view-fault";

export function readViewFault(scope: ViewScope): boolean {
  try {
    if (typeof sessionStorage === "undefined") return false;
    return sessionStorage.getItem(VIEW_FAULT_STORAGE_KEY) === scope;
  } catch {
    return false;
  }
}

export function setViewFault(scope: ViewScope | null): void {
  try {
    if (typeof sessionStorage === "undefined") return;
    if (scope === null) sessionStorage.removeItem(VIEW_FAULT_STORAGE_KEY);
    else sessionStorage.setItem(VIEW_FAULT_STORAGE_KEY, scope);
  } catch {
    // Fault injection is best-effort for tests and evidence.
  }
}
