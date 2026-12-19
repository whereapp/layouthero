export interface UpdateDecisionInput {
  waitingVersion: string | null;
  currentVersion: string;
  dirty: boolean;
  requested: boolean;
  deferred: boolean;
}

export type UpdateDecision = "none" | "offer" | "defer" | "activate";

export const UPDATE_AVAILABLE_MESSAGE = "Dostępna nowa wersja aplikacji. Zapisz zmiany, aby ją włączyć.";
export const UPDATE_DEFERRED_MESSAGE = "Nowa wersja poczeka na zapis zmian. Nie zamknięto niezapisanej pracy.";
export const UPDATE_READY_MESSAGE = "Nowa wersja jest aktywna. Odśwież kartę, aby jej użyć.";

/**
 * Version A (old tabs) and version B (new build) must never mix.
 * Activation of the waiting worker is deferred while the editor has unsaved changes,
 * and only an explicit request or a previous deferral starts the switch after save.
 */
export function decideUpdateAction(input: UpdateDecisionInput): UpdateDecision {
  if (!input.waitingVersion || input.waitingVersion === input.currentVersion) {
    return "none";
  }
  if (input.dirty) {
    return "defer";
  }
  if (input.requested || input.deferred) {
    return "activate";
  }
  return "offer";
}
