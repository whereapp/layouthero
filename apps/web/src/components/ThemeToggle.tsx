import * as React from "react";
import { Moon, Sun } from "lucide-react";
import { Button } from "./Button";

export interface ThemeToggleProps {
  theme: "light" | "dark";
  onToggle: () => void;
  "aria-label"?: string;
}

export const ThemeToggle: React.FC<ThemeToggleProps> = ({ theme, onToggle, "aria-label": ariaLabel = "Toggle theme" }) => {
  return (
    <Button variant="ghost" size="compact" onClick={onToggle} aria-label={ariaLabel} aria-pressed={theme === "dark"}>
      {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
      <span className="visually-hidden">{theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}</span>
    </Button>
  );
};
