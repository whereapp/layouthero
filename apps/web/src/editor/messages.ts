import type { ProjectSessionState } from "../storage/index.ts";

export function commandConflictMessage(error: { code: string; message: string }): string | null {
  switch (error.code) {
    case "REVISION_CONFLICT":
      return `Konflikt rewizji. ${error.message}`;
    case "FORBIDDEN":
      return "To polecenie jest zablokowane dla bieżącej roli.";
    case "NOTHING_TO_UNDO":
      return "Nie ma nic do cofnięcia.";
    case "NOTHING_TO_REDO":
      return "Nie ma nic do ponowienia.";
    default:
      return null;
  }
}

export function isBlockingCommandCode(code: string): boolean {
  return code === "REVISION_CONFLICT" || code === "FORBIDDEN";
}

export function storageStatusText(state: ProjectSessionState | null): { text: string; alert: boolean } {
  if (!state) return { text: "Otwieranie zapisu…", alert: false };
  if (state.status === "conflict") {
    if (state.lastError?.code === "TAB_CONFLICT") {
      return {
        text: "Konflikt kart: inna karta zapisała ten projekt. Lokalne zmiany są nadal otwarte.",
        alert: true,
      };
    }
    if (state.lastError?.code === "REVISION_CONFLICT") {
      return {
        text: "Konflikt rewizji zapisu. Lokalne zmiany są nadal otwarte i nie zostały zapisane.",
        alert: true,
      };
    }
    return {
      text: "Projekt zmienił się w innej karcie. Zmiany lokalne są nadal otwarte.",
      alert: true,
    };
  }
  if (state.status === "error") {
    if (state.lastError?.code === "QUOTA_EXCEEDED") {
      return {
        text: "Brak miejsca w magazynie lokalnym. Zmiany nadal są w edytorze i nie zostały zapisane. Pobierz kopię odzyskiwania lub zwolnij miejsce i ponów zapis.",
        alert: true,
      };
    }
    return { text: "Nie udało się zapisać zmian.", alert: true };
  }
  if (state.status === "saving") return { text: "Zapisywanie…", alert: false };
  if (state.dirty) return { text: "Niezapisane zmiany", alert: false };
  return { text: "Zapisano lokalnie", alert: false };
}
