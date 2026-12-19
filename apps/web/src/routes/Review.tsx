import * as React from "react";
import { Button } from "../components/Button";
import { LocalProjectContext, type LocalProject } from "../components/LocalProjectContext";
import { parseId, type Document, type Operation } from "@layouthero/core";
import { ProposalEngine, type Proposal } from "@layouthero/proposal";
import { ScopedTaskComposer } from "@layouthero/task-composer";
import {
  nextDensityPreference,
  nextThemePreference,
  resetPreferences,
  updatePreferences,
  usePreferences,
} from "../preferences";

export const Review: React.FC = () => {
  const project = React.useContext(LocalProjectContext);
  return (
    <div className="lh-route lh-review">
      <h1>Review</h1>
      <p className="lh-subtitle">Findings, quality gates, and approvals.</p>
      {project ? <AiApprovalPanel project={project} /> : null}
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

interface LastPilotRun {
  runId: string;
  elapsedMs: number;
  tokensEstimated?: number;
  cost: "unknown";
  status: string;
}

function firstRootIds(doc: Document): string[] {
  const ids: string[] = [];
  for (const page of doc.manifest.pages) {
    for (const root of page.ordered_root_ids) {
      if (!ids.includes(root.value)) ids.push(root.value);
    }
  }
  return ids;
}

function AiApprovalPanel({ project }: { project: LocalProject }) {
  const { commands, session } = project;
  const [document, setDocument] = React.useState(() => commands.getDocument());
  const [brief, setBrief] = React.useState("Zmień kolor ramki na zielony");
  const rootIds = React.useMemo(() => firstRootIds(document), [document]);
  const [frameId, setFrameId] = React.useState(() => rootIds[0] ?? "");
  const [proposal, setProposal] = React.useState<Proposal | null>(null);
  const [lastRun, setLastRun] = React.useState<LastPilotRun | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<{ text: string; error: boolean }>({
    text: "Brak aktywnej propozycji.",
    error: false,
  });
  const engineRef = React.useRef<ProposalEngine | null>(null);

  React.useEffect(() => {
    if (!frameId && rootIds.length > 0) setFrameId(rootIds[0]!);
  }, [frameId, rootIds]);

  const persistDocument = React.useCallback(
    (next: Document) => {
      const history = commands.exportHistory();
      const points = session.getNamedPoints();
      session.markDirty(next, history, points);
      void session.save();
    },
    [commands, session],
  );

  const propose = React.useCallback(async () => {
    const current = commands.getDocument();
    if (!frameId) {
      setStatus({ text: "Wybierz ramkę przed utworzeniem propozycji.", error: true });
      return;
    }
    setBusy(true);
    setStatus({ text: "Tworzę propozycję…", error: false });
    try {
      const engine = new ProposalEngine();
      engineRef.current = engine;
      const composer = new ScopedTaskComposer({ maxRetries: 0 });
      const job = composer.createJob({
        brief,
        selectedFrameIds: [frameId],
        selectedTokenIds: [],
        assetIds: [],
        revision: String(current.manifest.revision),
        model: "mock-local",
        budget: { model: "mock-local", maxEstimatedTokens: 500 },
      });
      const started = performance.now();
      const operation: Operation = {
        kind: "SetStyle",
        id: parseId(frameId),
        paint: { kind: "solid", r: 16, g: 185, b: 129, a: 255 },
      };
      const outcome = await composer.runJob(job.id, async ({ context }) => {
        const created = engine.createProposal(current, [operation], context);
        if (!created.ok) throw new Error(created.error.message);
        return {
          proposalId: created.value.id,
          affectedFrameIds: created.value.diff.affected_frame_ids.map((id) => id.value),
          changedTokenIds: [],
          summary: `Zmiana koloru ramki ${frameId}`,
        };
      });
      const elapsedMs = Math.round(performance.now() - started);
      const history = composer.getHistory()[0];
      setLastRun({
        runId: outcome.ok ? outcome.result.runId : `failed-${Date.now()}`,
        elapsedMs,
        tokensEstimated: history?.actualTokens ?? history?.estimatedTokens,
        cost: "unknown",
        status: outcome.ok ? (outcome.result.status ?? "done") : outcome.error.code,
      });
      if (!outcome.ok) {
        setStatus({ text: `Nie udało się utworzyć propozycji: ${outcome.error.message}`, error: true });
        return;
      }
      const proposalId = outcome.result.proposalId;
      const created = proposalId ? engine.getProposal(proposalId) : undefined;
      if (!created) {
        setStatus({ text: "Brak propozycji po zakończeniu zadania.", error: true });
        return;
      }
      setProposal(created);
      setStatus({
        text: `Propozycja ${created.id} gotowa (rewizja ${created.base_revision}).`,
        error: false,
      });
    } catch (error) {
      setStatus({
        text: `Błąd zadania: ${error instanceof Error ? error.message : String(error)}`,
        error: true,
      });
    } finally {
      setBusy(false);
    }
  }, [brief, commands, frameId]);

  const approve = React.useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !proposal) return;
    const result = engine.applyProposal(commands, proposal.id, "owner-1");
    if (!result.ok) {
      setStatus({ text: `Nie zatwierdzono: ${result.error.message}`, error: true });
      return;
    }
    const next = commands.getDocument();
    setDocument(next);
    if (proposal.base_revision !== next.manifest.revision) {
      persistDocument(next);
    }
    const updated = engine.getProposal(proposal.id);
    if (updated) setProposal({ ...updated });
    setStatus({
      text: `Zatwierdzono propozycję ${proposal.id} w rewizji ${result.value.revision}.`,
      error: false,
    });
  }, [commands, persistDocument, proposal]);

  const reject = React.useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !proposal) return;
    const result = engine.rejectProposal(proposal.id);
    if (!result.ok) {
      setStatus({ text: `Nie odrzucono: ${result.error.message}`, error: true });
      return;
    }
    setProposal({ ...result.value });
    setStatus({ text: `Odrzucono propozycję ${proposal.id}. Dokument bez zmian.`, error: false });
  }, [proposal]);

  const undo = React.useCallback(() => {
    const engine = engineRef.current;
    if (!engine || !proposal) return;
    const result = engine.undoProposal(commands, proposal.id);
    if (!result.ok) {
      setStatus({ text: `Nie cofnięto: ${result.error.message}`, error: true });
      return;
    }
    const next = commands.getDocument();
    setDocument(next);
    persistDocument(next);
    const updated = engine.getProposal(proposal.id);
    if (updated) setProposal({ ...updated });
    setStatus({
      text: `Cofnięto propozycję ${proposal.id}. Nowa rewizja ${result.value.revision}.`,
      error: false,
    });
  }, [commands, persistDocument, proposal]);

  const statusKind = proposal?.status ?? "brak";
  const canApprove = !busy && proposal !== null && (statusKind === "draft" || statusKind === "review");
  const canReject = !busy && proposal !== null && (statusKind === "draft" || statusKind === "review");
  const canUndo = !busy && proposal !== null && statusKind === "applied";

  return (
    <section className="lh-review-card" data-testid="ai-approval" aria-label="Propozycje AI">
      <h3>Propozycje AI (tryb mock-local)</h3>
      <p>
        Deterministyczny podgląd lokalny (model: <code>mock-local</code>; nie wywołuje zewnętrznego dostawcy AI).
        Proponuje stałą zmianę koloru ramki na zielony — dokument zmienia się dopiero po zatwierdzeniu.
      </p>
      <div className="lh-inspector-field">
        <label htmlFor="ai-brief">Polecenie AI</label>
        <input
          id="ai-brief"
          className="lh-inspector-input"
          value={brief}
          onChange={(event) => setBrief(event.currentTarget.value)}
        />
      </div>
      <div className="lh-inspector-field">
        <label htmlFor="ai-frame">Ramka</label>
        <select
          id="ai-frame"
          className="lh-inspector-input"
          value={frameId}
          onChange={(event) => setFrameId(event.currentTarget.value)}
        >
          {rootIds.map((id) => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>
      </div>
      <Button variant="primary" size="compact" disabled={busy || !frameId} onClick={() => void propose()}>
        Zaproponuj zmianę
      </Button>
      <p
        role={status.error ? "alert" : "status"}
        data-testid="ai-status"
        className={status.error ? "lh-inspector-status lh-inspector-status--error" : "lh-inspector-status"}
      >
        {status.text}
      </p>
      {proposal && (
        <div data-testid="ai-proposal" data-proposal-status={proposal.status}>
          <p>
            Propozycja: {proposal.id} · status: {proposal.status} · rewizja bazowa: {proposal.base_revision}
          </p>
          <p data-testid="ai-diff">
            Zmienione: {proposal.diff.modified_ids.map((id) => id.value).join(", ") || "brak"} · Ramki:{" "}
            {proposal.diff.affected_frame_ids.map((id) => id.value).join(", ") || "brak"}
          </p>
          <div className="lh-editor-actions">
            <Button variant="primary" size="compact" disabled={!canApprove} onClick={approve}>
              Zatwierdź
            </Button>
            <Button variant="ghost" size="compact" disabled={!canReject} onClick={reject}>
              Odrzuć
            </Button>
            <Button variant="ghost" size="compact" disabled={!canUndo} onClick={undo}>
              Cofnij
            </Button>
          </div>
        </div>
      )}
      {lastRun && (
        <p data-testid="ai-run" className="lh-inspector-hint">
          Przebieg: {lastRun.status} · czas: {lastRun.elapsedMs} ms · tokeny:{" "}
          {lastRun.tokensEstimated ?? "nieznane"} · koszt: {lastRun.cost === "unknown" ? "nieznany (brak cennika)" : lastRun.cost}
        </p>
      )}
    </section>
  );
}

export const SettingsConnections: React.FC = () => {
  return (
    <div className="lh-route lh-settings">
      <h1>Connections</h1>
      <p className="lh-subtitle">Provider status, credentials, and MCP tool scopes.</p>
      <div className="lh-settings-list">
        <article className="lh-setting-card">
          <h3>Custom provider</h3>
          <p>Configure endpoint, model, and test capabilities.</p>
          <p id="connections-provider-reason" className="lh-hint">
            Niedostępne w lokalnej wersji alpha (brak magazynu poświadczeń dostawcy AI).
          </p>
          <Button variant="ghost" disabled aria-describedby="connections-provider-reason">Configure</Button>
        </article>
        <article className="lh-setting-card">
          <h3>MCP server</h3>
          <p>Scoped tool catalog and transport settings.</p>
          <p id="connections-mcp-reason" className="lh-hint">
            Niedostępne w przeglądarkowej wersji alpha (brak uruchomionego lokalnego serwera MCP).
          </p>
          <Button variant="ghost" disabled aria-describedby="connections-mcp-reason">Manage</Button>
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
