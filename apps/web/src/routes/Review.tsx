import * as React from "react";
import { Button } from "../components/Button";
import {
  nextDensityPreference,
  nextThemePreference,
  resetPreferences,
  updatePreferences,
  usePreferences,
} from "../preferences";

export const Review: React.FC = () => {
  return (
    <div className="lh-route lh-review">
      <h1>Review</h1>
      <p className="lh-subtitle">Findings, quality gates, and approvals.</p>
      <div className="lh-review-grid">
        <article className="lh-review-card">
          <h3>Quality audit</h3>
          <p>Deterministic checks for the current revision.</p>
        </article>
        <article className="lh-review-card">
          <h3>Findings</h3>
          <p>Filter by severity, rule, and viewport.</p>
        </article>
        <article className="lh-review-card">
          <h3>Approvals</h3>
          <p>Review and approve agent proposals.</p>
        </article>
      </div>
    </div>
  );
};

export const SettingsConnections: React.FC = () => {
  return (
    <div className="lh-route lh-settings">
      <h1>Connections</h1>
      <p className="lh-subtitle">Provider status, credentials, and MCP tool scopes.</p>
      <div className="lh-settings-list">
        <article className="lh-setting-card">
          <h3>Custom provider</h3>
          <p>Configure endpoint, model, and test capabilities.</p>
          <Button variant="ghost" disabled>Configure</Button>
        </article>
        <article className="lh-setting-card">
          <h3>MCP server</h3>
          <p>Scoped tool catalog and transport settings.</p>
          <Button variant="ghost" disabled>Manage</Button>
        </article>
      </div>
    </div>
  );
};

export const SettingsPreferences: React.FC = () => {
  const preferences = usePreferences();
  return (
    <div className="lh-route lh-settings">
      <h1>Preferences</h1>
      <p className="lh-subtitle">Appearance, keyboard shortcuts, and workspace settings.</p>
      <p className="lh-hint" role="status" data-testid="preferences-status">
        Motyw: {preferences.theme}. Gęstość: {preferences.density}.
      </p>
      <div className="lh-settings-list">
        <article className="lh-setting-card">
          <h3>Theme</h3>
          <p>Light, dark, or system preference.</p>
          <Button
            variant="ghost"
            onClick={() => updatePreferences({ theme: nextThemePreference(preferences.theme) })}
          >
            Change theme
          </Button>
        </article>
        <article className="lh-setting-card">
          <h3>Interface density</h3>
          <p>Compact or comfortable controls.</p>
          <Button
            variant="ghost"
            onClick={() => updatePreferences({ density: nextDensityPreference(preferences.density) })}
          >
            Change density
          </Button>
        </article>
        <article className="lh-setting-card">
          <h3>Reset workspace</h3>
          <p>Preferences affect chrome only. Project documents are not modified.</p>
          <Button variant="danger" size="compact" onClick={() => resetPreferences()}>
            Reset preferences
          </Button>
        </article>
      </div>
    </div>
  );
};
