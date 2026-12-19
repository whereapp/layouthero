import * as React from "react";
import { Drawer } from "./Drawer";
import { Button } from "./Button";
import { formatShortcut } from "../editor/commands";
import type { TutorialStatus } from "../tutorial";
import { resetOnboardingHints } from "./OnboardingHints";
import { SourceLink } from "./SourceLink";

const SHORTCUTS = [
  { label: "Wybierz narzędzie", shortcut: "V", group: "Narzędzia" },
  { label: "Ramka", shortcut: "F", group: "Narzędzia" },
  { label: "Prostokąt", shortcut: "R", group: "Narzędzia" },
  { label: "Elipsa", shortcut: "O", group: "Narzędzia" },
  { label: "Tekst", shortcut: "T", group: "Narzędzia" },
  { label: "Ręka (pan)", shortcut: "H", group: "Narzędzia" },
  { label: "Cofnij", shortcut: "Mod+Z", group: "Edycja" },
  { label: "Ponów", shortcut: "Mod+Shift+Z", group: "Edycja" },
  { label: "Zapisz lokalnie", shortcut: "Mod+S", group: "Edycja" },
  { label: "Polecenia (paleta)", shortcut: "Mod+K", group: "Edycja" },
  { label: "Usuń zaznaczenie", shortcut: "Delete", group: "Edycja" },
  { label: "Powiększ", shortcut: "+", group: "Widok" },
  { label: "Pomniejsz", shortcut: "-", group: "Widok" },
  { label: "Zamknij pomoc", shortcut: "Escape", group: "Pomoc" },
] as const;

export interface HelpTutorialControls {
  status: TutorialStatus | "not-started";
  step: number;
  totalSteps: number;
  onResume: () => void;
}

interface HelpDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  tutorial?: HelpTutorialControls | null;
}

function tutorialStatusText(tutorial: HelpTutorialControls): string {
  switch (tutorial.status) {
    case "paused":
      return `Samouczek wstrzymany na kroku ${tutorial.step + 1} z ${tutorial.totalSteps}.`;
    case "active":
      return `Samouczek jest otwarty na kroku ${tutorial.step + 1} z ${tutorial.totalSteps}.`;
    case "completed":
      return "Samouczek ukończony. Możesz uruchomić go ponownie.";
    case "skipped":
      return "Samouczek pominięty. Możesz go uruchomić w dowolnym momencie.";
    default:
      return "Samouczek projektu jest dostępny dla bieżącego projektu.";
  }
}

function tutorialActionLabel(status: HelpTutorialControls["status"]): string {
  if (status === "paused" || status === "active") return "Wznów samouczek";
  if (status === "completed") return "Uruchom samouczek ponownie";
  return "Rozpocznij samouczek";
}

export const HelpDrawer: React.FC<HelpDrawerProps> = ({ isOpen, onClose, tutorial }) => {
  const groups = React.useMemo(() => {
    const map = new Map<string, typeof SHORTCUTS[number][]>();
    for (const item of SHORTCUTS) {
      const list = map.get(item.group) ?? [];
      list.push(item);
      map.set(item.group, list);
    }
    return map;
  }, []);

  return (
    <Drawer
      isOpen={isOpen}
      onClose={onClose}
      title="Pomoc i skróty klawiaturowe"
      drawerId="help-drawer"
    >
      <section className="lh-help-section">
        <h3 className="lh-help-section-title">Skróty klawiaturowe</h3>
        <p className="lh-help-hint">
          Użyj palety poleceń ({formatShortcut("Mod+K")}) aby wyszukać i uruchomić dowolną komendę.
        </p>
        <div className="lh-help-shortcuts-grid">
          {[...groups.entries()].map(([group, items]) => (
            <div key={group} className="lh-help-shortcut-group">
              <h4 className="lh-help-group-title">{group}</h4>
              <ul className="lh-help-shortcut-list">
                {items.map((item) => (
                  <li key={`${group}-${item.shortcut}-${item.label}`} className="lh-help-shortcut-item">
                    <span className="lh-help-shortcut-label">{item.label}</span>
                    <kbd className="lh-kbd">{formatShortcut(item.shortcut)}</kbd>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>

      <section className="lh-help-section">
        <h3 className="lh-help-section-title">Onboarding</h3>
        <p className="lh-help-hint">
          Podpowiedzi pojawiają się przy pierwszym użyciu. Możesz je odrzucić i przywrócić z tego menu.
        </p>
        <Button
          variant="ghost"
          size="compact"
          onClick={() => {
            resetOnboardingHints();
            onClose();
          }}
        >
          Pokaż podpowiedzi startowe ponownie
        </Button>
        {tutorial && (
          <div className="lh-help-tutorial">
            <h4 className="lh-help-group-title">Samouczek projektu</h4>
            <p className="lh-help-hint" data-testid="help-tutorial-status">
              {tutorialStatusText(tutorial)}
            </p>
            <Button variant="primary" size="compact" onClick={tutorial.onResume}>
              {tutorialActionLabel(tutorial.status)}
            </Button>
          </div>
        )}
      </section>

      <section className="lh-help-section">
        <h3 className="lh-help-section-title">O aplikacji</h3>
        <p className="lh-help-hint">
          LayoutHero &mdash; narzędzie do projektowania interfejsów. Wersja pre-alpha.
        </p>
        <p className="lh-help-hint">
          Źródła: AGPL-3.0-only. Brak wymaganego konta ani dostawcy AI w trybie lokalnym.
        </p>
        <p className="lh-help-hint">
          <SourceLink />
        </p>
      </section>
    </Drawer>
  );
};

HelpDrawer.displayName = "HelpDrawer";
