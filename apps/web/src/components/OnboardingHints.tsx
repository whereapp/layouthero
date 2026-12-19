import * as React from "react";
import { Button } from "./Button";
import { safeStorageGet, safeStorageRemove, safeStorageSet } from "../preferences";

export const ONBOARDING_STORAGE_KEY = "layouthero:onboarding-dismissed-v1";
export const ONBOARDING_CHANGED_EVENT = "layouthero:onboarding-changed";

export function resetOnboardingHints(): void {
  safeStorageRemove(ONBOARDING_STORAGE_KEY);
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ONBOARDING_CHANGED_EVENT));
  }
}

export interface TutorialPanelProps {
  step: number;
  totalSteps: number;
  title: string;
  body: string;
  onNext: () => void;
  onPause: () => void;
  onSkip: () => void;
}

interface OnboardingHintsProps {
  onDismiss: () => void;
  modifierLabel: string;
  tutorial?: TutorialPanelProps | null;
}

export const OnboardingHints: React.FC<OnboardingHintsProps> = ({
  onDismiss,
  modifierLabel,
  tutorial,
}) => {
  const [dismissed, setDismissed] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    const sync = () => {
      setDismissed(safeStorageGet(ONBOARDING_STORAGE_KEY) === "1");
    };
    sync();
    window.addEventListener(ONBOARDING_CHANGED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(ONBOARDING_CHANGED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const dismissAll = () => {
    safeStorageSet(ONBOARDING_STORAGE_KEY, "1");
    setDismissed(true);
    window.dispatchEvent(new Event(ONBOARDING_CHANGED_EVENT));
    onDismiss();
  };

  if (tutorial) {
    const isLast = tutorial.step >= tutorial.totalSteps - 1;
    return (
      <div className="lh-onboarding-hints lh-tutorial" role="region" aria-label="Samouczek projektu">
        <div className="lh-onboarding-hint">
          <p className="lh-tutorial-progress">
            Krok {tutorial.step + 1} z {tutorial.totalSteps}
          </p>
          <h3 className="lh-onboarding-title">{tutorial.title}</h3>
          <p className="lh-onboarding-body">{tutorial.body}</p>
          <div className="lh-onboarding-actions">
            <Button variant="primary" size="compact" onClick={tutorial.onNext}>
              {isLast ? "Zakończ" : "Dalej"}
            </Button>
            {!isLast && (
              <Button variant="ghost" size="compact" onClick={tutorial.onPause}>
                Przerwij
              </Button>
            )}
            <Button variant="ghost" size="compact" onClick={tutorial.onSkip}>
              Pomiń samouczek
            </Button>
          </div>
        </div>
      </div>
    );
  }

  if (dismissed) return null;

  return (
    <div className="lh-onboarding-hints" role="region" aria-label="Podpowiedzi startowe">
      <div className="lh-onboarding-hint">
        <h3 className="lh-onboarding-title">Witaj w LayoutHero</h3>
        <p className="lh-onboarding-body">
          Zacznij od pustego projektu lub zaimportuj istniejący plik .lhproj.
          Nie wymagamy konta ani dostawcy AI w trybie lokalnym.
        </p>
        <div className="lh-onboarding-actions">
          <Button variant="ghost" size="compact" onClick={dismissAll}>
            Nie pokazuj ponownie
          </Button>
        </div>
      </div>

      <div className="lh-onboarding-hint">
        <h3 className="lh-onboarding-title">Skróty klawiaturowe</h3>
        <p className="lh-onboarding-body">
          Użyj {modifierLabel}+K aby otworzyć paletę poleceń, {modifierLabel}+Z aby cofnąć,
          Escape aby zamknąć panel.
        </p>
      </div>

      <div className="lh-onboarding-hint">
        <h3 className="lh-onboarding-title">Motyw i gęstość</h3>
        <p className="lh-onboarding-body">
          Przełącz jasny/ciemny motyw w nagłówku otwartego projektu lub w ustawieniach (/settings/preferences). Gęstość kompaktowa/wygodna jest dostępna w ustawieniach.
        </p>
      </div>
    </div>
  );
};

OnboardingHints.displayName = "OnboardingHints";
