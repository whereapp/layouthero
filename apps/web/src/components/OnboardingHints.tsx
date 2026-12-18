import * as React from "react";
import { Button } from "./Button";

const ONBOARDING_KEY = "layouthero:onboarding-dismissed-v1";

interface OnboardingHintsProps {
  onDismiss: () => void;
  modifierLabel: string;
}

export const OnboardingHints: React.FC<OnboardingHintsProps> = ({ onDismiss, modifierLabel }) => {
  const [dismissed, setDismissed] = React.useState<boolean | null>(null);

  React.useEffect(() => {
    const stored = localStorage.getItem(ONBOARDING_KEY);
    setDismissed(stored === "1");
  }, []);

  const dismissAll = () => {
    localStorage.setItem(ONBOARDING_KEY, "1");
    setDismissed(true);
    onDismiss();
  };

  const reset = () => {
    localStorage.removeItem(ONBOARDING_KEY);
    setDismissed(false);
  };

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
          <Button variant="primary" size="compact" onClick={reset}>
            Przywróć podpowiedzi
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
          Przełącz jasny/ciemny motyw w nagłówku. Gęstość kompaktowa/wygodna jest dostępna w ustawieniach.
        </p>
      </div>
    </div>
  );
};

OnboardingHints.displayName = "OnboardingHints";
