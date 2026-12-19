import * as React from "react";
import { useContext, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import {
  addAction,
  createStarterBrief,
  currentAcceptedDecisions,
  isBriefDocument,
  linkScreenFrame,
  renameRequirement,
  resolveRequirementReview,
  supersedeDecision,
  updateRequirementAcceptance,
  validateBriefGraph,
  type BriefDocument,
} from "@layouthero/core";
import { Button } from "../components/Button";
import { LocalProjectContext } from "../components/LocalProjectContext";

const STORAGE_PREFIX = "layouthero.brief.";

interface FrameOption {
  id: string;
  name: string;
}

function collectFrames(project: React.ContextType<typeof LocalProjectContext>): FrameOption[] {
  const document = project?.commands.getDocument();
  if (!document) return [];
  const frames: FrameOption[] = [];
  const seen = new Set<string>();
  for (const page of document.manifest.pages) {
    for (const node of page.nodes) {
      if (node.kind === "frame" && !seen.has(node.id.value)) {
        seen.add(node.id.value);
        frames.push({ id: node.id.value, name: node.name });
      }
    }
  }
  return frames;
}

function domKey(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, "-");
}

function loadBrief(storageKey: string, title: string, frames: FrameOption[]): BriefDocument {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isBriefDocument(parsed)) return parsed;
    }
  } catch {
    // Unreadable or unavailable storage falls back to a fresh starter brief.
  }
  return createStarterBrief(title, frames.map((frame) => frame.id));
}

function persistBrief(storageKey: string, brief: BriefDocument): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(brief));
  } catch {
    // The editor keeps working in memory when local storage is unavailable.
  }
}

export const Plan: React.FC = () => {
  const { projectId } = useParams();
  const project = useContext(LocalProjectContext);
  const storageKey = `${STORAGE_PREFIX}${projectId ?? "default"}`;
  const frames = useMemo(() => collectFrames(project), [project]);
  const [brief, setBrief] = useState<BriefDocument>(() =>
    loadBrief(storageKey, project?.opened.title ?? "Nowy projekt", frames),
  );
  const [newDecision, setNewDecision] = useState("");
  const [newDecisionRationale, setNewDecisionRationale] = useState("");
  const [newActionFrom, setNewActionFrom] = useState("");
  const [newActionTo, setNewActionTo] = useState("");
  const [newActionName, setNewActionName] = useState("");
  const [newActionRequirement, setNewActionRequirement] = useState("");
  const decisionInputId = React.useId();
  const rationaleInputId = React.useId();
  const actionFromId = React.useId();
  const actionToId = React.useId();
  const actionNameId = React.useId();
  const actionRequirementId = React.useId();

  React.useEffect(() => {
    persistBrief(storageKey, brief);
  }, [brief, storageKey]);

  const validation = useMemo(
    () => validateBriefGraph(brief, { knownFrameIds: frames.map((frame) => frame.id) }),
    [brief, frames],
  );
  const stateOptions = useMemo(
    () =>
      brief.screens.flatMap((screen) =>
        screen.states.map((state) => ({
          id: state.id,
          label: `${screen.name}: ${state.name}`,
        })),
      ),
    [brief.screens],
  );
  const activeDecisions = currentAcceptedDecisions(brief);
  const activeDecision = activeDecisions[0] ?? null;
  const criticalStateCount = brief.screens.reduce(
    (sum, screen) => sum + screen.states.filter((state) => state.critical).length,
    0,
  );
  const criticalActionCount = brief.actions.filter((action) => action.critical).length;

  const updateTitle = (requirementId: string, title: string) => setBrief(renameRequirement(brief, requirementId, title));
  const updateAcceptance = (requirementId: string, acceptance: string) =>
    setBrief(updateRequirementAcceptance(brief, requirementId, acceptance));
  const markReviewed = (requirementId: string) => setBrief(resolveRequirementReview(brief, requirementId));
  const updateFrame = (screenId: string, frameId: string | null) =>
    setBrief(linkScreenFrame(brief, screenId, frameId));
  const repairFrame = (screenId: string) => updateFrame(screenId, frames[0]?.id ?? null);

  const submitDecision = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!activeDecision || !newDecision.trim() || !newDecisionRationale.trim()) return;
    setBrief(
      supersedeDecision(brief, activeDecision.id, {
        decision: newDecision.trim(),
        rationale: newDecisionRationale.trim(),
        source: "owner",
      }),
    );
    setNewDecision("");
    setNewDecisionRationale("");
  };

  const submitAction = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const from = newActionFrom || stateOptions[0]?.id || "";
    const to = newActionTo || stateOptions[0]?.id || "";
    const requirementId = newActionRequirement || brief.requirements[0]?.id || "";
    if (!from || !to || !requirementId) return;
    setBrief(
      addAction(brief, {
        from,
        to,
        action: newActionName.trim() || "Przejście",
        requirementId,
        critical: false,
      }),
    );
    setNewActionName("");
  };

  return (
    <div className="lh-route lh-plan">
      <h1>Plan</h1>
      <p className="lh-subtitle">Product brief, screen inventory, and traceability.</p>
      <p className="lh-brief-version" data-testid="brief-version">
        Wersja briefu: {brief.version} · {brief.title}
      </p>

      <section className="lh-plan-card lh-brief-card" aria-labelledby="brief-product-heading">
        <h3 id="brief-product-heading">Product brief</h3>
        <p>{brief.summary}</p>
        <div
          className="lh-brief-issues"
          data-testid="brief-issues"
          role={validation.ok ? "status" : "alert"}
          data-ok={validation.ok ? "true" : "false"}
        >
          {validation.ok ? (
            <p>Brak błędów grafu: 0 sierot, 0 cykli, mapowanie kompletne.</p>
          ) : (
            <>
              <p>
                Wykryto {validation.issues.length} problemów grafu: sieroty {validation.counts.orphans}, cykle{" "}
                {validation.counts.cycles}, wiszące przejścia {validation.counts.danglingTransitions}, niespójności{" "}
                {validation.counts.traceabilityMismatches}, brakujące ramki {validation.counts.missingFrames}.
              </p>
              <ul data-testid="brief-issue-list">
                {validation.issues.map((issue, index) => (
                  <li key={`${issue.code}-${issue.entityId ?? "graph"}-${index}`}>
                    <code>{issue.code}</code> {issue.message}
                  </li>
                ))}
              </ul>
            </>
          )}
          <p data-testid="brief-coverage">
            Pokrycie K01: {validation.coverage.mappedCriticalPairs}/{validation.coverage.totalCriticalPairs} krytycznych
            par = {validation.coverage.criticalCoveragePct}% · wymagania {validation.coverage.mappedRequirements}/
            {validation.coverage.totalRequirements} · stany krytyczne {criticalStateCount} · akcje krytyczne{" "}
            {criticalActionCount}
          </p>
        </div>
      </section>

      <section className="lh-plan-card lh-brief-card" aria-labelledby="brief-traceability-heading">
        <h3 id="brief-traceability-heading">Traceability</h3>
        <p>Wymagania z trwałym ID, edytowalną nazwą i kryteriami akceptacji.</p>
        <div className="lh-brief-list" data-testid="requirement-list">
          {brief.requirements.map((requirement) => {
            const acceptanceError = !requirement.acceptance.trim();
            const titleId = `brief-title-${domKey(requirement.id)}`;
            const acceptanceId = `brief-acceptance-${domKey(requirement.id)}`;
            const linkedScreens = brief.screens.filter((screen) => requirement.screenIds.includes(screen.id));
            const linkedActions = brief.actions.filter((action) => requirement.actionIds.includes(action.id));
            return (
              <article
                key={requirement.id}
                className="lh-brief-item"
                data-testid={`requirement-${requirement.id}`}
                data-requirement-id={requirement.id}
              >
                <div className="lh-brief-item-head">
                  <code data-testid={`requirement-id-${requirement.id}`}>{requirement.id}</code>
                  <span className="lh-brief-badge">{requirement.priority}</span>
                  {requirement.reviewNeeded ? (
                    <span className="lh-brief-badge lh-brief-badge--review" data-testid={`review-needed-${requirement.id}`}>
                      Do przeglądu po zmianie decyzji
                    </span>
                  ) : null}
                </div>
                <div className="lh-inspector-field">
                  <label htmlFor={titleId}>Tytuł wymagania {requirement.id}</label>
                  <input
                    id={titleId}
                    className="lh-inspector-input"
                    data-testid={`requirement-title-${requirement.id}`}
                    value={requirement.title}
                    onChange={(event) => updateTitle(requirement.id, event.currentTarget.value)}
                  />
                </div>
                <div className="lh-inspector-field">
                  <label htmlFor={acceptanceId}>Kryteria akceptacji {requirement.id}</label>
                  <textarea
                    id={acceptanceId}
                    className="lh-inspector-input lh-brief-textarea"
                    data-testid={`requirement-acceptance-${requirement.id}`}
                    value={requirement.acceptance}
                    aria-invalid={acceptanceError}
                    aria-describedby={acceptanceError ? `${acceptanceId}-error` : undefined}
                    onChange={(event) => updateAcceptance(requirement.id, event.currentTarget.value)}
                  />
                </div>
                {acceptanceError ? (
                  <p
                    id={`${acceptanceId}-error`}
                    className="lh-brief-error"
                    role="alert"
                    data-testid={`requirement-acceptance-error-${requirement.id}`}
                  >
                    Puste kryteria akceptacji dla {requirement.id}. Uzupełnij je, aby wymaganie było mapowalne.
                  </p>
                ) : null}
                {requirement.reviewNeeded ? (
                  <Button
                    variant="ghost"
                    size="compact"
                    onClick={() => markReviewed(requirement.id)}
                    data-testid={`resolve-review-${requirement.id}`}
                  >
                    Oznacz jako sprawdzone
                  </Button>
                ) : null}
                <p className="lh-brief-trace" data-testid={`requirement-trace-${requirement.id}`}>
                  Ekrany: {linkedScreens.map((screen) => screen.name).join(", ") || "brak"} · stany:{" "}
                  {requirement.stateIds.length} · akcje: {linkedActions.map((action) => action.action).join(", ") || "brak"}{" "}
                  · dowody: {requirement.evidenceIds.join(", ") || "brak"}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <section className="lh-plan-card lh-brief-card" aria-labelledby="brief-inventory-heading">
        <h3 id="brief-inventory-heading">Screen inventory</h3>
        <p>Mapa produktu: przepływy, ekrany, stany i przejścia powiązane z rzeczywistymi ramkami.</p>
        <div className="lh-brief-list">
          {brief.screens.map((screen) => {
            const frameMissing =
              Boolean(screen.frameId) && !frames.some((frame) => frame.id === screen.frameId);
            const frameLabelId = `brief-frame-${domKey(screen.id)}`;
            return (
              <article key={screen.id} className="lh-brief-item" data-testid={`screen-${screen.id}`}>
                <div className="lh-brief-item-head">
                  <strong>{screen.name}</strong>
                  <code>{screen.id}</code>
                </div>
                <p className="lh-brief-trace">
                  Przepływ: {screen.flowId} · wymaganie: {screen.requirementId}
                </p>
                <div className="lh-inspector-field">
                  <label htmlFor={frameLabelId}>Ramka dla ekranu {screen.name}</label>
                  <select
                    id={frameLabelId}
                    className="lh-inspector-input"
                    data-testid={`screen-frame-${screen.id}`}
                    value={screen.frameId ?? ""}
                    onChange={(event) => updateFrame(screen.id, event.currentTarget.value || null)}
                  >
                    <option value="">Brak powiązanej ramki</option>
                    {frames.map((frame) => (
                      <option key={frame.id} value={frame.id}>
                        {frame.name} ({frame.id})
                      </option>
                    ))}
                  </select>
                </div>
                {frameMissing ? (
                  <div className="lh-brief-error" role="alert" data-testid={`missing-frame-${screen.id}`}>
                    <p>Ramka {screen.frameId} nie istnieje w projekcie.</p>
                    <Button
                      variant="primary"
                      size="compact"
                      onClick={() => repairFrame(screen.id)}
                      data-testid={`repair-frame-${screen.id}`}
                    >
                      Napraw powiązanie
                    </Button>
                  </div>
                ) : null}
                <ul className="lh-brief-states">
                  {screen.states.map((state) => (
                    <li key={state.id}>
                      {state.name} ({state.id}){state.critical ? " · krytyczny" : ""}
                      {state.required ? " · wymagany" : ""}
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
        <form className="lh-brief-form" onSubmit={submitAction}>
          <h4>Dodaj przejście</h4>
          <div className="lh-inspector-field">
            <label htmlFor={actionFromId}>Od stanu</label>
            <select
              id={actionFromId}
              className="lh-inspector-input"
              data-testid="action-from"
              value={newActionFrom || stateOptions[0]?.id || ""}
              onChange={(event) => setNewActionFrom(event.currentTarget.value)}
            >
              {stateOptions.map((state) => (
                <option key={state.id} value={state.id}>
                  {state.label}
                </option>
              ))}
            </select>
          </div>
          <div className="lh-inspector-field">
            <label htmlFor={actionToId}>Do stanu</label>
            <select
              id={actionToId}
              className="lh-inspector-input"
              data-testid="action-to"
              value={newActionTo || stateOptions[0]?.id || ""}
              onChange={(event) => setNewActionTo(event.currentTarget.value)}
            >
              {stateOptions.map((state) => (
                <option key={state.id} value={state.id}>
                  {state.label}
                </option>
              ))}
            </select>
          </div>
          <div className="lh-inspector-field">
            <label htmlFor={actionNameId}>Nazwa akcji</label>
            <input
              id={actionNameId}
              className="lh-inspector-input"
              data-testid="action-name"
              value={newActionName}
              onChange={(event) => setNewActionName(event.currentTarget.value)}
            />
          </div>
          <div className="lh-inspector-field">
            <label htmlFor={actionRequirementId}>Wymaganie akcji</label>
            <select
              id={actionRequirementId}
              className="lh-inspector-input"
              data-testid="action-requirement"
              value={newActionRequirement || brief.requirements[0]?.id || ""}
              onChange={(event) => setNewActionRequirement(event.currentTarget.value)}
            >
              {brief.requirements.map((requirement) => (
                <option key={requirement.id} value={requirement.id}>
                  {requirement.id} — {requirement.title}
                </option>
              ))}
            </select>
          </div>
          <Button variant="ghost" size="compact" type="submit" data-testid="action-add">
            Dodaj akcję
          </Button>
        </form>
      </section>

      <section className="lh-plan-card lh-brief-card" aria-labelledby="brief-decisions-heading">
        <h3 id="brief-decisions-heading">Decision memory</h3>
        <p>Aktualne zaakceptowane decyzje i historia decyzji zastąpionych.</p>
        <ul className="lh-brief-list" data-testid="decision-list">
          {brief.decisions.map((decision) => (
            <li
              key={decision.id}
              className="lh-brief-item"
              data-testid={`decision-${decision.id}`}
              data-decision-status={decision.status}
            >
              <div className="lh-brief-item-head">
                <code>{decision.id}</code>
                <span className="lh-brief-badge">{decision.status === "accepted" ? "aktywna" : "zastąpiona"}</span>
              </div>
              <p>{decision.decision}</p>
              <p className="lh-brief-trace">
                Uzasadnienie: {decision.rationale} · źródło: {decision.source}
                {decision.supersededBy ? ` · zastąpiona przez ${decision.supersededBy}` : ""}
              </p>
            </li>
          ))}
        </ul>
        {activeDecision ? (
          <form className="lh-brief-form" onSubmit={submitDecision}>
            <h4>Zastąp aktywną decyzję ({activeDecision.id})</h4>
            <div className="lh-inspector-field">
              <label htmlFor={decisionInputId}>Nowa decyzja</label>
              <input
                id={decisionInputId}
                className="lh-inspector-input"
                data-testid="decision-decision"
                value={newDecision}
                onChange={(event) => setNewDecision(event.currentTarget.value)}
              />
            </div>
            <div className="lh-inspector-field">
              <label htmlFor={rationaleInputId}>Uzasadnienie nowej decyzji</label>
              <input
                id={rationaleInputId}
                className="lh-inspector-input"
                data-testid="decision-rationale"
                value={newDecisionRationale}
                onChange={(event) => setNewDecisionRationale(event.currentTarget.value)}
              />
            </div>
            <Button variant="ghost" size="compact" type="submit" data-testid="decision-submit">
              Zastąp aktywną decyzję
            </Button>
          </form>
        ) : (
          <p role="status">Brak aktywnej decyzji. Dodaj decyzję przed dalszą pracą.</p>
        )}
      </section>
    </div>
  );
};
