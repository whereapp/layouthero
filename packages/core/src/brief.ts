// Structured brief and Product Map graph (C6-01 / M6-01, M6-02).
// Stable requirement/flow/screen/state IDs, editable acceptance, orphan and
// cycle checks, traceable mapping, and K01 critical-pair coverage.

export const BRIEF_SCHEMA = "layouthero-brief-v1" as const;

export type BriefPriority = "must" | "should" | "could";

export interface BriefAudience {
  id: string;
  name: string;
  jobs: string;
  source: string;
  assumption: boolean;
}

export interface BriefScenario {
  id: string;
  personaId: string;
  title: string;
  source: string;
  assumption: boolean;
}

export interface BriefDecision {
  id: string;
  decision: string;
  rationale: string;
  source: string;
  status: "accepted" | "superseded";
  supersededBy?: string;
  supersededAtVersion?: number;
}

export interface BriefRequirement {
  id: string;
  title: string;
  priority: BriefPriority;
  acceptance: string;
  decisionIds: string[];
  scenarioIds: string[];
  flowIds: string[];
  screenIds: string[];
  stateIds: string[];
  actionIds: string[];
  dependsOn: string[];
  evidenceIds: string[];
  reviewNeeded?: boolean;
}

export interface BriefFlow {
  id: string;
  title: string;
  requirementIds: string[];
  screenIds: string[];
}

export interface BriefState {
  id: string;
  name: string;
  critical: boolean;
  required: boolean;
}

export interface BriefScreen {
  id: string;
  name: string;
  flowId: string;
  requirementId: string;
  frameId: string | null;
  states: BriefState[];
}

export interface BriefAction {
  id: string;
  from: string;
  to: string;
  action: string;
  requirementId: string;
  critical: boolean;
}

export interface BriefDocument {
  schema: typeof BRIEF_SCHEMA;
  version: number;
  updatedAt: string;
  title: string;
  summary: string;
  audience: BriefAudience[];
  scenarios: BriefScenario[];
  decisions: BriefDecision[];
  requirements: BriefRequirement[];
  flows: BriefFlow[];
  screens: BriefScreen[];
  actions: BriefAction[];
}

export type BriefIssueCode =
  | "DUPLICATE_ID"
  | "ORPHAN_REFERENCE"
  | "UNMAPPED_REQUIREMENT"
  | "TRACEABILITY_MISMATCH"
  | "DANGLING_TRANSITION"
  | "ACTION_CYCLE"
  | "REQUIREMENT_CYCLE"
  | "EMPTY_ACCEPTANCE"
  | "MISSING_FRAME";

export interface BriefIssue {
  code: BriefIssueCode;
  severity: "error" | "warning";
  message: string;
  entityId?: string;
  path?: string;
}

export interface BriefCoverage {
  totalRequirements: number;
  mappedRequirements: number;
  requirementsWithAcceptance: number;
  totalCriticalPairs: number;
  mappedCriticalPairs: number;
  criticalCoveragePct: number;
  totalStates: number;
  totalActions: number;
}

export interface BriefValidationResult {
  ok: boolean;
  issues: BriefIssue[];
  counts: {
    orphans: number;
    cycles: number;
    danglingTransitions: number;
    traceabilityMismatches: number;
    unmappedRequirements: number;
    emptyAcceptances: number;
    missingFrames: number;
  };
  coverage: BriefCoverage;
}

export interface BriefValidationOptions {
  knownFrameIds?: Iterable<string>;
}

export interface SupersedeDecisionInput {
  id?: string;
  decision: string;
  rationale: string;
  source: string;
}

export interface AddActionInput {
  id?: string;
  from: string;
  to: string;
  action: string;
  requirementId: string;
  critical?: boolean;
}

function nextId(prefix: string, existing: Set<string>): string {
  let index = 1;
  while (existing.has(`${prefix}-${index}`)) index += 1;
  return `${prefix}-${index}`;
}

function cloneBrief(brief: BriefDocument): BriefDocument {
  return {
    ...brief,
    audience: brief.audience.map((entry) => ({ ...entry })),
    scenarios: brief.scenarios.map((entry) => ({ ...entry })),
    decisions: brief.decisions.map((entry) => ({ ...entry })),
    requirements: brief.requirements.map((entry) => ({
      ...entry,
      decisionIds: [...entry.decisionIds],
      scenarioIds: [...entry.scenarioIds],
      flowIds: [...entry.flowIds],
      screenIds: [...entry.screenIds],
      stateIds: [...entry.stateIds],
      actionIds: [...entry.actionIds],
      dependsOn: [...entry.dependsOn],
      evidenceIds: [...entry.evidenceIds],
    })),
    flows: brief.flows.map((entry) => ({
      ...entry,
      requirementIds: [...entry.requirementIds],
      screenIds: [...entry.screenIds],
    })),
    screens: brief.screens.map((entry) => ({
      ...entry,
      states: entry.states.map((state) => ({ ...state })),
    })),
    actions: brief.actions.map((entry) => ({ ...entry })),
  };
}

function bumped(brief: BriefDocument): BriefDocument {
  return { ...brief, version: brief.version + 1, updatedAt: new Date().toISOString() };
}

export function createStarterBrief(title: string, frameIds: readonly string[] = []): BriefDocument {
  const now = new Date().toISOString();
  const frame1 = frameIds[0] ?? null;
  const frame2 = frameIds[1] ?? null;
  return {
    schema: BRIEF_SCHEMA,
    version: 1,
    updatedAt: now,
    title: title.trim() || "Nowy projekt",
    summary: "Lokalny brief produktu z mapą wymagań, ekranów, stanów i przejść.",
    audience: [
      {
        id: "aud-1",
        name: "Właściciel projektu",
        jobs: "Tworzy lokalny projekt i sprawdza jego strukturę bez konta.",
        source: "starter brief",
        assumption: true,
      },
    ],
    scenarios: [
      {
        id: "sc-1",
        personaId: "aud-1",
        title: "Od pustej listy projektów do zapisanego dokumentu",
        source: "starter brief",
        assumption: true,
      },
    ],
    decisions: [
      {
        id: "dec-1",
        decision: "Praca lokalna i deterministyczny eksport bez zewnętrznego dostawcy.",
        rationale: "Brak konta i sieci wymagany dla podstawowego przepływu.",
        source: "starter brief",
        status: "accepted",
      },
    ],
    requirements: [
      {
        id: "req-1",
        title: "Utwórz i otwórz projekt",
        priority: "must",
        acceptance: "Nowy projekt pojawia się na liście, otwiera się i przechodzi do stanu z projektem.",
        decisionIds: ["dec-1"],
        scenarioIds: ["sc-1"],
        flowIds: ["flow-1"],
        screenIds: ["screen-1"],
        stateIds: ["screen-1:empty", "screen-1:default"],
        actionIds: ["act-1"],
        dependsOn: [],
        evidenceIds: ["apps/web/src/routes/Projects.tsx"],
      },
      {
        id: "req-2",
        title: "Edytuj i zapisz dokument",
        priority: "must",
        acceptance: "Edycja tworzy nową rewizję, zapis utrwala ją lokalnie, a cofnięcie wraca do poprzedniego stanu.",
        decisionIds: ["dec-1"],
        scenarioIds: ["sc-1"],
        flowIds: ["flow-2"],
        screenIds: ["screen-2"],
        stateIds: ["screen-2:default", "screen-2:edit"],
        actionIds: ["act-2"],
        dependsOn: ["req-1"],
        evidenceIds: ["apps/web/src/routes/Design.tsx"],
      },
    ],
    flows: [
      {
        id: "flow-1",
        title: "Utworzenie projektu",
        requirementIds: ["req-1"],
        screenIds: ["screen-1"],
      },
      {
        id: "flow-2",
        title: "Edycja dokumentu",
        requirementIds: ["req-2"],
        screenIds: ["screen-2"],
      },
    ],
    screens: [
      {
        id: "screen-1",
        name: "Lista projektów",
        flowId: "flow-1",
        requirementId: "req-1",
        frameId: frame1,
        states: [
          { id: "screen-1:empty", name: "Pusto", critical: false, required: true },
          { id: "screen-1:default", name: "Domyślny", critical: true, required: true },
        ],
      },
      {
        id: "screen-2",
        name: "Edytor projektu",
        flowId: "flow-2",
        requirementId: "req-2",
        frameId: frame2,
        states: [
          { id: "screen-2:default", name: "Domyślny", critical: true, required: true },
          { id: "screen-2:edit", name: "Edycja", critical: false, required: true },
        ],
      },
    ],
    actions: [
      {
        id: "act-1",
        from: "screen-1:empty",
        to: "screen-1:default",
        action: "Utwórz projekt",
        requirementId: "req-1",
        critical: true,
      },
      {
        id: "act-2",
        from: "screen-2:default",
        to: "screen-2:edit",
        action: "Edytuj",
        requirementId: "req-2",
        critical: false,
      },
    ],
  };
}

export function isBriefDocument(value: unknown): value is BriefDocument {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<BriefDocument>;
  return (
    candidate.schema === BRIEF_SCHEMA &&
    typeof candidate.version === "number" &&
    typeof candidate.title === "string" &&
    Array.isArray(candidate.audience) &&
    Array.isArray(candidate.scenarios) &&
    Array.isArray(candidate.decisions) &&
    Array.isArray(candidate.requirements) &&
    Array.isArray(candidate.flows) &&
    Array.isArray(candidate.screens) &&
    Array.isArray(candidate.actions)
  );
}

export function renameRequirement(brief: BriefDocument, id: string, title: string): BriefDocument {
  if (!brief.requirements.some((entry) => entry.id === id)) {
    throw new Error(`Unknown requirement: ${id}`);
  }
  return bumped({
    ...brief,
    requirements: brief.requirements.map((entry) => (entry.id === id ? { ...entry, title } : { ...entry })),
  });
}

export function updateRequirementAcceptance(brief: BriefDocument, id: string, acceptance: string): BriefDocument {
  if (!brief.requirements.some((entry) => entry.id === id)) {
    throw new Error(`Unknown requirement: ${id}`);
  }
  return bumped({
    ...brief,
    requirements: brief.requirements.map((entry) =>
      entry.id === id ? { ...entry, acceptance } : { ...entry },
    ),
  });
}

export function resolveRequirementReview(brief: BriefDocument, id: string): BriefDocument {
  if (!brief.requirements.some((entry) => entry.id === id)) {
    throw new Error(`Unknown requirement: ${id}`);
  }
  return bumped({
    ...brief,
    requirements: brief.requirements.map((entry) =>
      entry.id === id ? { ...entry, reviewNeeded: false } : { ...entry },
    ),
  });
}

export function supersedeDecision(
  brief: BriefDocument,
  oldDecisionId: string,
  input: SupersedeDecisionInput,
): BriefDocument {
  const old = brief.decisions.find((entry) => entry.id === oldDecisionId);
  if (!old) throw new Error(`Unknown decision: ${oldDecisionId}`);
  if (old.status !== "accepted") throw new Error(`Decision is not active: ${oldDecisionId}`);
  const existing = new Set(brief.decisions.map((entry) => entry.id));
  const newId = input.id ?? nextId("dec", existing);
  if (existing.has(newId)) throw new Error(`Decision already exists: ${newId}`);
  const nextVersion = brief.version + 1;
  const next = cloneBrief(brief);
  next.version = nextVersion;
  next.updatedAt = new Date().toISOString();
  next.decisions = brief.decisions.map((entry) =>
    entry.id === oldDecisionId
      ? { ...entry, status: "superseded", supersededBy: newId, supersededAtVersion: nextVersion }
      : { ...entry },
  );
  next.decisions.push({
    id: newId,
    decision: input.decision,
    rationale: input.rationale,
    source: input.source,
    status: "accepted",
  });
  next.requirements = brief.requirements.map((entry) =>
    entry.decisionIds.includes(oldDecisionId)
      ? { ...entry, decisionIds: [...entry.decisionIds], reviewNeeded: true }
      : { ...entry, decisionIds: [...entry.decisionIds] },
  );
  return next;
}

export function linkScreenFrame(brief: BriefDocument, screenId: string, frameId: string | null): BriefDocument {
  if (!brief.screens.some((entry) => entry.id === screenId)) {
    throw new Error(`Unknown screen: ${screenId}`);
  }
  const next = cloneBrief(brief);
  next.screens = brief.screens.map((entry) => (entry.id === screenId ? { ...entry, frameId } : entry));
  return bumped(next);
}

export function addAction(brief: BriefDocument, input: AddActionInput): BriefDocument {
  const existingActions = new Set(brief.actions.map((entry) => entry.id));
  const id = input.id ?? nextId("act", existingActions);
  if (existingActions.has(id)) throw new Error(`Action already exists: ${id}`);
  const next = cloneBrief(brief);
  next.actions.push({
    id,
    from: input.from,
    to: input.to,
    action: input.action,
    requirementId: input.requirementId,
    critical: input.critical ?? false,
  });
  next.requirements = brief.requirements.map((entry) =>
    entry.id === input.requirementId && !entry.actionIds.includes(id)
      ? { ...entry, actionIds: [...entry.actionIds, id] }
      : { ...entry },
  );
  next.version = brief.version + 1;
  next.updatedAt = new Date().toISOString();
  return next;
}

export function currentAcceptedDecisions(brief: BriefDocument): BriefDecision[] {
  return brief.decisions.filter((entry) => entry.status === "accepted");
}

function detectCycles(edges: Map<string, string[]>): string[][] {
  const marks = new Map<string, 0 | 1 | 2>();
  const stack: string[] = [];
  const cycles: string[][] = [];
  const seen = new Set<string>();
  const visit = (node: string) => {
    marks.set(node, 1);
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      const mark = marks.get(next) ?? 0;
      if (mark === 0) {
        visit(next);
      } else if (mark === 1) {
        const start = stack.lastIndexOf(next);
        if (start >= 0) {
          const cycle = [...stack.slice(start), next];
          const key = cycle.join(" -> ");
          if (!seen.has(key)) {
            seen.add(key);
            cycles.push(cycle);
          }
        }
      }
    }
    stack.pop();
    marks.set(node, 2);
  };
  for (const node of edges.keys()) {
    if ((marks.get(node) ?? 0) === 0) visit(node);
  }
  return cycles;
}

export function validateBriefGraph(
  brief: BriefDocument,
  options: BriefValidationOptions = {},
): BriefValidationResult {
  const issues: BriefIssue[] = [];
  const add = (code: BriefIssueCode, message: string, entityId?: string, path?: string) => {
    issues.push({ code, severity: "error", message, entityId, path });
  };

  const audienceIds = new Set(brief.audience.map((entry) => entry.id));
  const scenarioIds = new Set(brief.scenarios.map((entry) => entry.id));
  const decisionIds = new Set(brief.decisions.map((entry) => entry.id));
  const requirementIds = new Set(brief.requirements.map((entry) => entry.id));
  const flowIds = new Set(brief.flows.map((entry) => entry.id));
  const screenIds = new Set(brief.screens.map((entry) => entry.id));
  const stateToScreen = new Map<string, BriefScreen>();
  const stateIds = new Set<string>();
  for (const screen of brief.screens) {
    for (const state of screen.states) {
      stateIds.add(state.id);
      stateToScreen.set(state.id, screen);
    }
  }
  const actionIds = new Set(brief.actions.map((entry) => entry.id));
  const knownFrames = options.knownFrameIds ? new Set(options.knownFrameIds) : null;

  const seenIds = new Map<string, string>();
  const registerId = (kind: string, id: string) => {
    const previous = seenIds.get(id);
    if (previous) {
      add("DUPLICATE_ID", `Identyfikator ${id} występuje więcej niż raz (${previous} i ${kind}).`, id);
    } else {
      seenIds.set(id, kind);
    }
  };
  for (const entry of brief.audience) registerId("audience", entry.id);
  for (const entry of brief.scenarios) registerId("scenario", entry.id);
  for (const entry of brief.decisions) registerId("decision", entry.id);
  for (const entry of brief.requirements) registerId("requirement", entry.id);
  for (const entry of brief.flows) registerId("flow", entry.id);
  for (const entry of brief.screens) {
    registerId("screen", entry.id);
    for (const state of entry.states) registerId("state", state.id);
  }
  for (const entry of brief.actions) registerId("action", entry.id);

  for (const scenario of brief.scenarios) {
    if (!audienceIds.has(scenario.personaId)) {
      add(
        "ORPHAN_REFERENCE",
        `Scenariusz ${scenario.id} wskazuje nieistniejącego odbiorcę ${scenario.personaId}.`,
        scenario.id,
        `scenarios.${scenario.id}.personaId`,
      );
    }
  }

  for (const decision of brief.decisions) {
    if (decision.status === "superseded" && decision.supersededBy && !decisionIds.has(decision.supersededBy)) {
      add(
        "ORPHAN_REFERENCE",
        `Decyzja ${decision.id} wskazuje nieistniejącą decyzję zastępującą ${decision.supersededBy}.`,
        decision.id,
        `decisions.${decision.id}.supersededBy`,
      );
    }
  }

  for (const requirement of brief.requirements) {
    if (!requirement.acceptance.trim()) {
      add(
        "EMPTY_ACCEPTANCE",
        `Wymaganie ${requirement.id} ma puste kryteria akceptacji.`,
        requirement.id,
        `requirements.${requirement.id}.acceptance`,
      );
    }
    if (requirement.screenIds.length === 0 && requirement.flowIds.length === 0) {
      add(
        "UNMAPPED_REQUIREMENT",
        `Wymaganie ${requirement.id} nie ma powiązanego ekranu ani przepływu.`,
        requirement.id,
        `requirements.${requirement.id}`,
      );
    }
    const referenceGroups: Array<[string[], Set<string>, string]> = [
      [requirement.decisionIds, decisionIds, "decisions"],
      [requirement.scenarioIds, scenarioIds, "scenarios"],
      [requirement.flowIds, flowIds, "flows"],
      [requirement.screenIds, screenIds, "screens"],
      [requirement.stateIds, stateIds, "states"],
      [requirement.actionIds, actionIds, "actions"],
      [requirement.dependsOn, requirementIds, "requirements"],
    ];
    for (const [ids, target, label] of referenceGroups) {
      for (const id of ids) {
        if (!target.has(id)) {
          add(
            "ORPHAN_REFERENCE",
            `Wymaganie ${requirement.id} wskazuje nieistniejący element ${label}: ${id}.`,
            requirement.id,
            `requirements.${requirement.id}.${label}`,
          );
        }
      }
    }
    for (const screenId of requirement.screenIds) {
      const screen = brief.screens.find((entry) => entry.id === screenId);
      if (screen && screen.requirementId !== requirement.id) {
        add(
          "TRACEABILITY_MISMATCH",
          `Ekran ${screen.id} wskazuje inne wymaganie niż ${requirement.id} w swojej liście.`,
          screen.id,
          `screens.${screen.id}.requirementId`,
        );
      }
    }
    for (const flowId of requirement.flowIds) {
      const flow = brief.flows.find((entry) => entry.id === flowId);
      if (flow && !flow.requirementIds.includes(requirement.id)) {
        add(
          "TRACEABILITY_MISMATCH",
          `Przepływ ${flow.id} nie zawiera wymagania ${requirement.id} w swojej liście.`,
          flow.id,
          `flows.${flow.id}.requirementIds`,
        );
      }
    }
    for (const actionId of requirement.actionIds) {
      const action = brief.actions.find((entry) => entry.id === actionId);
      if (action && action.requirementId !== requirement.id) {
        add(
          "TRACEABILITY_MISMATCH",
          `Akcja ${action.id} wskazuje inne wymaganie niż ${requirement.id}.`,
          action.id,
          `actions.${action.id}.requirementId`,
        );
      }
    }
    for (const stateId of requirement.stateIds) {
      const owner = stateToScreen.get(stateId);
      if (owner && !requirement.screenIds.includes(owner.id)) {
        add(
          "TRACEABILITY_MISMATCH",
          `Stan ${stateId} należy do ekranu ${owner.id}, którego nie ma na liście wymagania ${requirement.id}.`,
          requirement.id,
          `requirements.${requirement.id}.stateIds`,
        );
      }
    }
  }

  for (const flow of brief.flows) {
    for (const requirementId of flow.requirementIds) {
      if (!requirementIds.has(requirementId)) {
        add(
          "ORPHAN_REFERENCE",
          `Przepływ ${flow.id} wskazuje nieistniejące wymaganie ${requirementId}.`,
          flow.id,
          `flows.${flow.id}.requirementIds`,
        );
      } else {
        const requirement = brief.requirements.find((entry) => entry.id === requirementId);
        if (requirement && !requirement.flowIds.includes(flow.id)) {
          add(
            "TRACEABILITY_MISMATCH",
            `Wymaganie ${requirement.id} nie wskazuje przepływu ${flow.id} w swojej liście.`,
            flow.id,
            `flows.${flow.id}.requirementIds`,
          );
        }
      }
    }
    for (const screenId of flow.screenIds) {
      if (!screenIds.has(screenId)) {
        add(
          "ORPHAN_REFERENCE",
          `Przepływ ${flow.id} wskazuje nieistniejący ekran ${screenId}.`,
          flow.id,
          `flows.${flow.id}.screenIds`,
        );
      } else {
        const screen = brief.screens.find((entry) => entry.id === screenId);
        if (screen && screen.flowId !== flow.id) {
          add(
            "TRACEABILITY_MISMATCH",
            `Ekran ${screen.id} wskazuje inny przepływ niż ${flow.id}.`,
            screen.id,
            `screens.${screen.id}.flowId`,
          );
        }
      }
    }
  }

  for (const screen of brief.screens) {
    if (!requirementIds.has(screen.requirementId)) {
      add(
        "ORPHAN_REFERENCE",
        `Ekran ${screen.id} wskazuje nieistniejące wymaganie ${screen.requirementId}.`,
        screen.id,
        `screens.${screen.id}.requirementId`,
      );
    } else {
      const requirement = brief.requirements.find((entry) => entry.id === screen.requirementId);
      if (requirement && !requirement.screenIds.includes(screen.id)) {
        add(
          "TRACEABILITY_MISMATCH",
          `Wymaganie ${requirement.id} nie wskazuje ekranu ${screen.id} w swojej liście.`,
          screen.id,
          `screens.${screen.id}.requirementId`,
        );
      }
      if (requirement) {
        for (const state of screen.states) {
          if (!requirement.stateIds.includes(state.id)) {
            add(
              "TRACEABILITY_MISMATCH",
              `Stan ${state.id} nie jest przypisany do wymagania ${requirement.id}.`,
              state.id,
              `screens.${screen.id}.states`,
            );
          }
        }
      }
    }
    if (!flowIds.has(screen.flowId)) {
      add(
        "ORPHAN_REFERENCE",
        `Ekran ${screen.id} wskazuje nieistniejący przepływ ${screen.flowId}.`,
        screen.id,
        `screens.${screen.id}.flowId`,
      );
    } else {
      const flow = brief.flows.find((entry) => entry.id === screen.flowId);
      if (flow && !flow.screenIds.includes(screen.id)) {
        add(
          "TRACEABILITY_MISMATCH",
          `Przepływ ${flow.id} nie wskazuje ekranu ${screen.id} w swojej liście.`,
          screen.id,
          `screens.${screen.id}.flowId`,
        );
      }
    }
    if (screen.frameId && knownFrames && !knownFrames.has(screen.frameId)) {
      add(
        "MISSING_FRAME",
        `Ramka ${screen.frameId} powiązana z ekranem ${screen.name} nie istnieje w projekcie.`,
        screen.id,
        `screens.${screen.id}.frameId`,
      );
    }
  }

  for (const action of brief.actions) {
    if (!stateIds.has(action.from)) {
      add(
        "DANGLING_TRANSITION",
        `Akcja ${action.id} wychodzi z nieistniejącego stanu ${action.from}.`,
        action.id,
        `actions.${action.id}.from`,
      );
    }
    if (!stateIds.has(action.to)) {
      add(
        "DANGLING_TRANSITION",
        `Akcja ${action.id} prowadzi do nieistniejącego stanu ${action.to}.`,
        action.id,
        `actions.${action.id}.to`,
      );
    }
    if (!requirementIds.has(action.requirementId)) {
      add(
        "ORPHAN_REFERENCE",
        `Akcja ${action.id} wskazuje nieistniejące wymaganie ${action.requirementId}.`,
        action.id,
        `actions.${action.id}.requirementId`,
      );
    } else {
      const requirement = brief.requirements.find((entry) => entry.id === action.requirementId);
      if (requirement && !requirement.actionIds.includes(action.id)) {
        add(
          "TRACEABILITY_MISMATCH",
          `Wymaganie ${requirement.id} nie wskazuje akcji ${action.id} w swojej liście.`,
          action.id,
          `actions.${action.id}.requirementId`,
        );
      }
    }
  }

  const actionEdges = new Map<string, string[]>();
  for (const stateId of stateIds) actionEdges.set(stateId, []);
  for (const action of brief.actions) {
    if (!actionEdges.has(action.from)) actionEdges.set(action.from, []);
    actionEdges.get(action.from)!.push(action.to);
  }
  const actionCycles = detectCycles(actionEdges);
  for (const cycle of actionCycles) {
    add("ACTION_CYCLE", `Cykl przejść: ${cycle.join(" -> ")}.`, cycle[0]);
  }

  const requirementEdges = new Map<string, string[]>();
  for (const requirement of brief.requirements) {
    requirementEdges.set(requirement.id, requirement.dependsOn.filter((id) => requirementIds.has(id)));
  }
  const requirementCycles = detectCycles(requirementEdges);
  for (const cycle of requirementCycles) {
    add("REQUIREMENT_CYCLE", `Cykl zależności wymagań: ${cycle.join(" -> ")}.`, cycle[0]);
  }

  let totalCriticalPairs = 0;
  let mappedCriticalPairs = 0;
  for (const screen of brief.screens) {
    const requirement = brief.requirements.find((entry) => entry.id === screen.requirementId);
    for (const state of screen.states) {
      if (!state.critical) continue;
      totalCriticalPairs += 1;
      if (
        requirement &&
        requirement.acceptance.trim().length > 0 &&
        requirement.screenIds.includes(screen.id) &&
        requirement.stateIds.includes(state.id)
      ) {
        mappedCriticalPairs += 1;
      }
    }
  }
  for (const action of brief.actions) {
    if (!action.critical) continue;
    totalCriticalPairs += 1;
    const requirement = brief.requirements.find((entry) => entry.id === action.requirementId);
    if (
      requirement &&
      requirement.acceptance.trim().length > 0 &&
      requirement.actionIds.includes(action.id) &&
      stateIds.has(action.from) &&
      stateIds.has(action.to)
    ) {
      mappedCriticalPairs += 1;
    }
  }

  const totalRequirements = brief.requirements.length;
  const mappedRequirements = brief.requirements.filter(
    (entry) =>
      entry.acceptance.trim().length > 0 &&
      entry.screenIds.length > 0 &&
      entry.screenIds.every((id) => screenIds.has(id)),
  ).length;
  const requirementsWithAcceptance = brief.requirements.filter((entry) => entry.acceptance.trim().length > 0).length;

  const counts = {
    orphans: issues.filter((issue) => issue.code === "ORPHAN_REFERENCE" || issue.code === "UNMAPPED_REQUIREMENT").length,
    cycles: issues.filter((issue) => issue.code === "ACTION_CYCLE" || issue.code === "REQUIREMENT_CYCLE").length,
    danglingTransitions: issues.filter((issue) => issue.code === "DANGLING_TRANSITION").length,
    traceabilityMismatches: issues.filter((issue) => issue.code === "TRACEABILITY_MISMATCH").length,
    unmappedRequirements: issues.filter((issue) => issue.code === "UNMAPPED_REQUIREMENT").length,
    emptyAcceptances: issues.filter((issue) => issue.code === "EMPTY_ACCEPTANCE").length,
    missingFrames: issues.filter((issue) => issue.code === "MISSING_FRAME").length,
  };

  return {
    ok: issues.every((issue) => issue.severity !== "error"),
    issues,
    counts,
    coverage: {
      totalRequirements,
      mappedRequirements,
      requirementsWithAcceptance,
      totalCriticalPairs,
      mappedCriticalPairs,
      criticalCoveragePct:
        totalCriticalPairs === 0 ? 100 : Math.round((mappedCriticalPairs / totalCriticalPairs) * 10000) / 100,
      totalStates: stateIds.size,
      totalActions: brief.actions.length,
    },
  };
}
