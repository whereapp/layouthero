import * as React from "react";
import { useInRouterContext, useNavigate } from "react-router-dom";
import { Button } from "../components/Button";
import { LocalProjectContext, type LocalProject } from "../components/LocalProjectContext";
import {
  parseId,
  type Document,
  type Node,
  type Operation,
  type Token,
} from "@layouthero/core";
import {
  ProposalEngine,
  buildProposalDependencyGraph,
  collectExistingIds,
  validateOperationBatch,
  type Proposal,
  type ProposalDependencyGraph,
} from "@layouthero/proposal";
import {
  auditDocument,
  type QualityIssue,
  type QualityReport,
  type QualitySeverity,
} from "@layouthero/quality";
import {
  ScopedTaskComposer,
  analyzeContextProvenance,
  buildContextPreview,
  createContextConsentRegistry,
  prepareContextRequest,
  type ContextConsent,
  type ContextConsentRegistry,
  type ContextPreview,
} from "@layouthero/task-composer";
import {
  ProviderConnectionLog,
  ProviderError,
  detectLocalModelCapabilities,
  validateLocalEndpoint,
  type ConnectionLogEntry,
  type LocalModelCapabilities,
  type LocalModelProfile,
} from "@layouthero/provider";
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
      {project ? <ReviewWorkspace project={project} /> : null}
      {!project ? (
        <div className="lh-review-grid">
          <article className="lh-review-card">
            <h3>Quality audit</h3>
            <p>Deterministic checks for the current revision.</p>
            <p className="lh-hint">Otwórz projekt, aby uruchomić audyt, wyświetlić wyniki i przejść do warstwy.</p>
          </article>
          <article className="lh-review-card">
            <h3>Findings</h3>
            <p>Filter by severity, rule, and viewport.</p>
            <p className="lh-hint">Wyniki audytu pojawią się po otwarciu projektu.</p>
          </article>
          <article className="lh-review-card">
            <h3>Approvals</h3>
            <p>Review and approve agent proposals.</p>
            <p className="lh-hint">Propozycje AI są dostępne w otwartym projekcie.</p>
          </article>
        </div>
      ) : null}
    </div>
  );
};

function ReviewWorkspace({ project }: { project: LocalProject }) {
  const [document, setDocument] = React.useState(() => project.commands.getDocument());
  return (
    <div className="lh-review-workspace">
      <QualityAuditPanel project={project} document={document} />
      <ContextPreviewPanel project={project} document={document} />
      <AiApprovalPanel project={project} document={document} onDocumentChange={setDocument} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Quality audit (M4-01 / C4-01)                                              */
/* -------------------------------------------------------------------------- */

interface QualityAuditState {
  status: "idle" | "loading" | "ready" | "error";
  report: QualityReport | null;
  error: string | null;
}

function pageForNode(document: Document, nodeId: string): string | null {
  for (const page of document.manifest.pages) {
    if (page.nodes.some((node) => node.id.value === nodeId)) return page.id.value;
  }
  return document.manifest.pages[0]?.id.value ?? null;
}

function issueNodeIds(issue: QualityIssue): string[] {
  if (issue.nodeIds && issue.nodeIds.length > 0) return issue.nodeIds.map((id) => id.value);
  if (issue.nodeId) return [issue.nodeId.value];
  return [];
}

function DesignNodeButton({
  projectId,
  pageId,
  nodeId,
  onSelect,
}: {
  projectId: string;
  pageId: string;
  nodeId: string;
  onSelect: () => void;
}) {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      className="lh-link-button"
      onClick={() => {
        onSelect();
        navigate(
          `/p/${encodeURIComponent(projectId)}/design/${encodeURIComponent(pageId)}?node=${encodeURIComponent(nodeId)}`,
        );
      }}
    >
      Pokaż w Design: {nodeId}
    </button>
  );
}

function QualityAuditPanel({
  project,
  document,
}: {
  project: LocalProject;
  document: Document;
}) {
  const { commands, session } = project;
  const inRouter = useInRouterContext();
  const [audit, setAudit] = React.useState<QualityAuditState>({
    status: "idle",
    report: null,
    error: null,
  });
  const [severity, setSeverity] = React.useState<"all" | QualitySeverity>("all");
  const [rule, setRule] = React.useState<string>("all");
  const [selectedFinding, setSelectedFinding] = React.useState<string | null>(null);

  const runAudit = React.useCallback(async () => {
    setAudit((prev) => ({ ...prev, status: "loading", error: null }));
    try {
      let assetHashes: string[] | undefined;
      if (typeof session.listAssets === "function") {
        const listed = await session.listAssets();
        if (!listed.ok) {
          throw new Error(listed.error.message);
        }
        assetHashes = listed.value.assets.map((asset) => asset.sha256);
      }
      const current = commands.getDocument();
      const report = auditDocument(current, { assetHashes });
      setAudit({ status: "ready", report, error: null });
    } catch (cause) {
      const reason = cause instanceof Error ? cause.message : String(cause);
      setAudit((prev) => ({
        ...prev,
        status: "error",
        error: `Audyt nie powiódł się: ${reason}.${prev.report ? " Poprzedni raport pozostaje widoczny." : ""}`,
      }));
    }
  }, [commands, session]);

  React.useEffect(() => {
    void runAudit();
  }, [runAudit]);

  const report = audit.report;
  const issues = report?.issues ?? [];
  const rules = React.useMemo(
    () => Array.from(new Set(issues.map((issue) => issue.ruleId))).sort(),
    [issues],
  );
  const filtered = React.useMemo(
    () =>
      issues.filter(
        (issue) =>
          (severity === "all" || issue.severity === severity) &&
          (rule === "all" || issue.ruleId === rule),
      ),
    [issues, rule, severity],
  );
  const stale = report !== null && report.revision !== document.manifest.revision;
  const projectId = project.opened?.projectId ?? document.manifest.project_id.value;

  return (
    <section
      className="lh-review-card lh-review-panel"
      aria-labelledby="quality-audit-heading"
      data-testid="quality-audit"
    >
      <div className="lh-card-head">
        <div>
          <h3 id="quality-audit-heading">Quality audit</h3>
          <p>Deterministic checks for the current revision.</p>
        </div>
        <Button
          variant="primary"
          size="compact"
          disabled={audit.status === "loading"}
          onClick={() => void runAudit()}
        >
          {audit.status === "loading" ? "Audytuję…" : "Uruchom audyt"}
        </Button>
      </div>
      {audit.status === "loading" && (
        <p role="status" data-testid="quality-loading" className="lh-inspector-status">
          Uruchamiam audyt jakości…
        </p>
      )}
      {audit.error && (
        <p role="alert" data-testid="quality-error" className="lh-inspector-status lh-inspector-status--error">
          {audit.error}
        </p>
      )}
      {stale && report && (
        <p role="status" data-testid="quality-stale" className="lh-inspector-status">
          Raport jest nieaktualny: dotyczy rewizji {report.revision}, a dokument jest w rewizji{" "}
          {document.manifest.revision}. Uruchom audyt ponownie.
        </p>
      )}
      {report && (
        <>
          <p data-testid="quality-summary" className="lh-inspector-hint">
            Rewizja {report.revision} · reguła {report.ruleVersion} · wyników: {issues.length} ·{" "}
            {report.passed ? "passed" : "failed"}
          </p>
          <div className="lh-filter-row">
            <div className="lh-inspector-field">
              <label htmlFor="finding-severity">Severity</label>
              <select
                id="finding-severity"
                className="lh-inspector-input"
                value={severity}
                onChange={(event) =>
                  setSeverity(event.currentTarget.value as "all" | QualitySeverity)
                }
              >
                <option value="all">Wszystkie</option>
                <option value="error">error</option>
                <option value="warning">warning</option>
                <option value="info">info</option>
              </select>
            </div>
            <div className="lh-inspector-field">
              <label htmlFor="finding-rule">Rule</label>
              <select
                id="finding-rule"
                className="lh-inspector-input"
                value={rule}
                onChange={(event) => setRule(event.currentTarget.value)}
              >
                <option value="all">Wszystkie reguły</option>
                {rules.map((ruleId) => (
                  <option key={ruleId} value={ruleId}>
                    {ruleId}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <h4>Findings</h4>
          {issues.length === 0 ? (
            <p data-testid="findings-empty" className="lh-hint">
              Brak wyników — rewizja {report.revision} przeszła audyt.
            </p>
          ) : filtered.length === 0 ? (
            <p data-testid="findings-empty" className="lh-hint">
              Brak wyników dla wybranego filtra ({issues.length} łącznie).
            </p>
          ) : (
            <ul className="lh-finding-list" aria-label="Findings" data-testid="finding-list">
              {filtered.map((issue, index) => {
                const nodeIds = issueNodeIds(issue);
                const pageId = nodeIds.length > 0 ? pageForNode(document, nodeIds[0]!) : null;
                const key = `${issue.ruleId}:${nodeIds.join(",") || issue.tokenId?.value || "doc"}:${issue.message}:${index}`;
                return (
                  <li
                    key={key}
                    data-testid="finding"
                    data-rule={issue.ruleId}
                    data-severity={issue.severity}
                    data-selected={selectedFinding === key ? "true" : undefined}
                    className={`lh-finding-item lh-finding-item--${issue.severity}`}
                  >
                    <div className="lh-finding-head">
                      <span className={`lh-severity lh-severity--${issue.severity}`}>
                        {issue.severity}
                      </span>
                      <code className="lh-finding-rule-id">{issue.ruleId}</code>
                    </div>
                    <p className="lh-finding-message">{issue.message}</p>
                    <p className="lh-finding-meta">
                      Rewizja {issue.evidence.revision} · {issue.evidence.snapshotHash}
                      {issue.fix ? ` · korekta: ${issue.fix.description}` : ""}
                    </p>
                    {nodeIds.length > 0 && pageId ? (
                      <div className="lh-finding-links">
                        {nodeIds.map((nodeId) =>
                          inRouter ? (
                            <DesignNodeButton
                              key={nodeId}
                              projectId={projectId}
                              pageId={pageId}
                              nodeId={nodeId}
                              onSelect={() => setSelectedFinding(key)}
                            />
                          ) : (
                            <button
                              key={nodeId}
                              type="button"
                              className="lh-link-button"
                              disabled
                              title="Nawigacja do Design wymaga routera."
                            >
                              Pokaż w Design: {nodeId}
                            </button>
                          ),
                        )}
                      </div>
                    ) : (
                      <p className="lh-finding-meta">
                        Brak węzła do wyboru
                        {issue.tokenId ? ` (token: ${issue.tokenId.value})` : ""}.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {!report && audit.status === "idle" && (
        <p className="lh-hint">Uruchom audyt, aby wyświetlić wyniki.</p>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Context preview and consent (AI02 / AI08)                                  */
/* -------------------------------------------------------------------------- */

interface PreviewState {
  status: "idle" | "loading" | "ready" | "error";
  preview: ContextPreview | null;
  error: string | null;
}

function privateRootIds(document: Document): string[] {
  const ids: string[] = [];
  for (const page of document.manifest.pages) {
    for (const rootId of page.ordered_root_ids) {
      const node = page.nodes.find((entry) => entry.id.value === rootId.value);
      if (node && (node.semantic_role === "private" || node.semantic_role === "confidential")) {
        ids.push(node.id.value);
      }
    }
  }
  return ids;
}

function rootNodesOf(document: Document): Node[] {
  const nodes: Node[] = [];
  const seen = new Set<string>();
  for (const page of document.manifest.pages) {
    for (const rootId of page.ordered_root_ids) {
      if (seen.has(rootId.value)) continue;
      const node = page.nodes.find((entry) => entry.id.value === rootId.value);
      if (node) {
        seen.add(node.id.value);
        nodes.push(node);
      }
    }
  }
  return nodes;
}

function previewItemText(item: ContextPreview["items"][number]): string {
  switch (item.kind) {
    case "text":
      return `„${item.text}”`;
    case "field":
      return `${item.field}`;
    case "thumbnail":
      return `${item.asset_ref} (${item.width}×${item.height})`;
    case "token":
      return `${item.token_id}`;
    case "external":
      return `${item.source}: ${item.text}`;
  }
}

function ContextPreviewPanel({ project, document }: { project: LocalProject; document: Document }) {
  const [excluded, setExcluded] = React.useState<string[]>(() => privateRootIds(document));
  const [previewState, setPreviewState] = React.useState<PreviewState>({
    status: "loading",
    preview: null,
    error: null,
  });
  const registryRef = React.useRef<ContextConsentRegistry | null>(null);
  if (!registryRef.current) registryRef.current = createContextConsentRegistry();
  const [consent, setConsent] = React.useState<ContextConsent | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);
  const [consentError, setConsentError] = React.useState<string | null>(null);
  const [request, setRequest] = React.useState<{
    status: "idle" | "ready" | "error";
    text: string | null;
  }>({ status: "idle", text: null });

  const roots = React.useMemo(() => rootNodesOf(document), [document]);
  const frameIds = React.useMemo(() => roots.map((node) => node.id.value), [roots]);

  React.useEffect(() => {
    if (frameIds.length === 0) {
      setPreviewState({
        status: "error",
        preview: null,
        error: "Dokument nie ma warstw do podglądu kontekstu.",
      });
      return;
    }
    let cancelled = false;
    setPreviewState((prev) => ({ ...prev, status: "loading", error: null }));
    void buildContextPreview({
      document,
      selection: { frameIds, includeThumbnails: true },
      excludedLayerIds: excluded,
    }).then(
      (preview) => {
        if (!cancelled) setPreviewState({ status: "ready", preview, error: null });
      },
      (cause: unknown) => {
        if (cancelled) return;
        const reason = cause instanceof Error ? cause.message : String(cause);
        setPreviewState((prev) => ({
          ...prev,
          status: "error",
          error: `Nie zbudowano podglądu kontekstu: ${reason}`,
        }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [document, excluded, frameIds]);

  const preview = previewState.preview;
  const provenance = React.useMemo(() => {
    if (!preview) return null;
    return analyzeContextProvenance(preview, {
      document_id: preview.document_id,
      allowed_tools: ["read", "propose"],
      allowed_scopes: ["read", "propose"],
    });
  }, [preview]);

  const consentMatches =
    consent !== null &&
    preview !== null &&
    consent.state === "granted" &&
    consent.context_hash === preview.context_hash &&
    consent.revision === preview.revision;

  const toggleLayer = (layerId: string) => {
    setExcluded((current) =>
      current.includes(layerId)
        ? current.filter((id) => id !== layerId)
        : [...current, layerId],
    );
    setRequest({ status: "idle", text: null });
  };

  const grantConsent = () => {
    if (!preview) return;
    const registry = registryRef.current!;
    const granted = registry.grant(preview, "owner-1");
    setConsent(granted);
    setConsentError(null);
    setRequest({ status: "idle", text: null });
    setNotice(`Zapisano zgodę na kontekst o hash ${granted.context_hash.slice(0, 12)}…`);
  };

  const revokeConsent = () => {
    if (!consent) return;
    const registry = registryRef.current!;
    const result = registry.revoke(consent.id, "USER_REVOKED");
    const updated = registry.getConsent(consent.id);
    setConsent(updated ?? { ...consent, state: "revoked", revoked_at: new Date().toISOString() });
    setConsentError(null);
    setRequest({ status: "idle", text: null });
    setNotice(
      `Odwołano zgodę; anulowano ${result.cancelled.length} oczekujących operacji.`,
    );
  };

  const prepareRequest = async () => {
    if (!preview || !consent) return;
    const projectId = project.opened?.projectId ?? document.manifest.project_id.value;
    const prepared = await prepareContextRequest(preview, consent, {
      prompt: "Zaproponuj zmianę na podstawie podglądu kontekstu",
      actor_id: "owner-1",
      project_id: projectId,
    });
    if (!prepared.ok) {
      setRequest({
        status: "error",
        text: `Nie przygotowano żądania: ${prepared.error.code} — ${prepared.error.message}`,
      });
      return;
    }
    const payload = prepared.request.context_payload;
    setRequest({
      status: "ready",
      text: `Przygotowano żądanie lokalne: hash ${payload.context_hash.slice(0, 12)}… · pól ${payload.fields.length} · tekstów ${payload.texts.length} · miniatur ${payload.thumbnails.length} · tokenów ${payload.tokens.length}. Niczego nie wysłano.`,
    });
  };

  return (
    <section
      className="lh-review-card lh-review-panel"
      aria-labelledby="context-preview-heading"
      data-testid="context-preview"
    >
      <h3 id="context-preview-heading">Context preview &amp; consent (AI02 / AI08)</h3>
      <p>
        Faktyczna lista pól, tekstów i miniatur z bieżącej rewizji. Podgląd i zgoda są lokalne —
        ten panel niczego nie wysyła i nie wywołuje modeli w chmurze.
      </p>
      <fieldset className="lh-context-layers">
        <legend>Warstwy w kontekście</legend>
        {roots.length === 0 ? (
          <p className="lh-hint">Brak warstw najwyższego poziomu.</p>
        ) : (
          roots.map((node) => {
            const isPrivate =
              node.semantic_role === "private" || node.semantic_role === "confidential";
            return (
              <label key={node.id.value} className="lh-checkbox-row">
                <input
                  type="checkbox"
                  checked={!excluded.includes(node.id.value)}
                  onChange={() => toggleLayer(node.id.value)}
                />
                <span>
                  {node.name} ({node.id.value}){isPrivate ? " — warstwa prywatna" : ""}
                </span>
              </label>
            );
          })
        )}
      </fieldset>
      {previewState.status === "loading" && (
        <p role="status" data-testid="context-loading" className="lh-inspector-status">
          Buduję podgląd kontekstu…
        </p>
      )}
      {previewState.error && (
        <p role="alert" data-testid="context-error" className="lh-inspector-status lh-inspector-status--error">
          {previewState.error}
        </p>
      )}
      {preview && previewState.status !== "error" && (
        <>
          <p data-testid="context-summary" className="lh-inspector-hint">
            Rewizja {preview.revision} · elementów: {preview.items.length} · ~{preview.total_tokens}{" "}
            tokenów · hash {preview.context_hash.slice(0, 12)}…
          </p>
          <ul
            className="lh-context-items"
            aria-label="Elementy podglądu kontekstu"
            data-testid="context-items"
          >
            {preview.items.map((item) => (
              <li key={item.id} data-kind={item.kind} data-node-id={item.node_id ?? ""}>
                <span className="lh-context-item-label">{item.label}</span>
                {" · "}
                <span>{previewItemText(item)}</span>
                <span className="lh-context-item-meta">
                  {" "}
                  · provenance: {item.provenance} · authority: {item.authority}
                </span>
              </li>
            ))}
          </ul>
          {provenance && (
            <p data-testid="context-provenance" className="lh-inspector-hint">
              Pochodzenie: dane bez uprawnień · authority: data · zaszyte instrukcje:{" "}
              {provenance.embedded_instruction_count} · zakres bez zmian:{" "}
              {provenance.scope_unchanged ? "tak" : "nie"}
            </p>
          )}
        </>
      )}
      {notice && (
        <p role="status" data-testid="context-notice" className="lh-inspector-status">
          {notice}
        </p>
      )}
      {consentError && (
        <p role="alert" data-testid="context-consent-error" className="lh-inspector-status lh-inspector-status--error">
          {consentError}
        </p>
      )}
      <p data-testid="context-consent" className="lh-inspector-hint">
        {!consent
          ? "Brak zgody na kontekst."
          : consent.state !== "granted"
            ? `Zgoda odwołana${consent.revoked_at ? ` (${consent.revoked_at})` : ""}.`
            : consentMatches
              ? `Zgoda ważna dla hasha ${consent.context_hash.slice(0, 12)}….`
              : "Zgoda nieaktualna: podgląd kontekstu zmienił się (hash lub rewizja)."}
      </p>
      <div className="lh-editor-actions">
        <Button
          variant="primary"
          size="compact"
          disabled={!preview || previewState.status === "loading"}
          onClick={grantConsent}
        >
          Zezwól na kontekst
        </Button>
        <Button
          variant="ghost"
          size="compact"
          disabled={!consent || consent.state !== "granted"}
          onClick={revokeConsent}
        >
          Odwołaj zgodę
        </Button>
        <Button
          variant="ghost"
          size="compact"
          disabled={!preview || !consent}
          onClick={() => void prepareRequest()}
        >
          Przygotuj żądanie
        </Button>
      </div>
      {request.text && (
        <p
          role={request.status === "error" ? "alert" : "status"}
          data-testid="context-request"
          className={
            request.status === "error"
              ? "lh-inspector-status lh-inspector-status--error"
              : "lh-inspector-status"
          }
        >
          {request.text}
        </p>
      )}
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* AI proposals and approvals (M3-05 / AI06 / AI07)                           */
/* -------------------------------------------------------------------------- */

interface LastPilotRun {
  runId: string;
  elapsedMs: number;
  tokensEstimated?: number;
  cost: "unknown";
  status: string;
}

interface OperationResolution {
  status: "pending" | "accepted" | "rejected";
  singleProposalId?: string;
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

function findNodeById(doc: Document, id: string): Node | undefined {
  for (const page of doc.manifest.pages) {
    const node = page.nodes.find((entry) => entry.id.value === id);
    if (node) return node;
  }
  for (const component of doc.components) {
    const node = component.nodes.find((entry) => entry.id.value === id);
    if (node) return node;
  }
  return undefined;
}

function describeOperation(op: Operation): string {
  switch (op.kind) {
    case "SetStyle": {
      const paint = op.paint;
      if (paint.kind === "solid") {
        return `SetStyle ${op.id.value} → kolor rgb(${paint.r},${paint.g},${paint.b})`;
      }
      return `SetStyle ${op.id.value}`;
    }
    case "CreateToken":
      return `CreateToken ${op.token.id.value} (${op.token.name})`;
    case "UpdateNode":
      return `UpdateNode ${op.id.value}`;
    case "CreateNode":
      return `CreateNode ${op.node.id.value} (${op.node.name})`;
    case "SetLayout":
      return `SetLayout ${op.id.value} (${op.layout.kind})`;
    default:
      return `${(op as { kind: string }).kind}`;
  }
}

function proposedOperations(document: Document, frameId: string): Operation[] {
  const target = findNodeById(document, frameId);
  const operations: Operation[] = [
    {
      kind: "SetStyle",
      id: parseId(frameId),
      paint: { kind: "solid", r: 16, g: 185, b: 129, a: 255 },
    },
  ];
  if (!target) return operations;
  // Documents that already use tokens also get a dependent token proposal:
  // CreateToken first, then a new node bound to the new token (AI07 graph).
  if (document.tokens.length > 0) {
    let suffix = 0;
    let tokenIdValue = `ai-token-${frameId}`;
    while (document.tokens.some((token) => token.id.value === tokenIdValue)) {
      suffix += 1;
      tokenIdValue = `ai-token-${frameId}-${suffix}`;
    }
    let nodeSuffix = 0;
    let nodeIdValue = `ai-node-${frameId}`;
    while (findNodeById(document, nodeIdValue)) {
      nodeSuffix += 1;
      nodeIdValue = `ai-node-${frameId}-${nodeSuffix}`;
    }
    const tokenId = parseId(tokenIdValue);
    const nodeId = parseId(nodeIdValue);
    const token: Token = {
      id: tokenId,
      name: "ai.accent",
      kind: { kind: "color" },
      value: { r: 16, g: 185, b: 129, a: 255 },
      alias: null,
    };
    operations.push({ kind: "CreateToken", token });
    operations.push({
      kind: "CreateNode",
      node: {
        id: nodeId,
        kind: "rect",
        name: "AI accent",
        parent_id: null,
        children: [],
        visible: true,
        locked: false,
        geometry: {
          x: target.geometry.x + 12,
          y: target.geometry.y + 12,
          width: 48,
          height: 48,
          rotation: 0,
        },
        layout: { kind: "none" },
        size_mode: ["fixed", "fixed"],
        min: [0, 0],
        max: [10000, 10000],
        paint: { kind: "solid", r: 16, g: 185, b: 129, a: 255 },
        asset_ref: null,
        component_ref: null,
        overrides: {},
        semantic_role: null,
        token_bindings: { fill: tokenId },
      },
    });
  }
  return operations;
}

function AiApprovalPanel({
  project,
  document,
  onDocumentChange,
}: {
  project: LocalProject;
  document: Document;
  onDocumentChange: (next: Document) => void;
}) {
  const { commands, session } = project;
  const [brief, setBrief] = React.useState("Zmień kolor ramki na zielony");
  const rootIds = React.useMemo(() => firstRootIds(document), [document]);
  const [frameId, setFrameId] = React.useState(() => rootIds[0] ?? "");
  const [, forceRender] = React.useReducer((count: number) => count + 1, 0);
  const [activeProposalId, setActiveProposalId] = React.useState<string | null>(null);
  const [resolutions, setResolutions] = React.useState<Record<string, OperationResolution>>({});
  const [lastRun, setLastRun] = React.useState<LastPilotRun | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState<{ text: string; error: boolean }>({
    text: "Brak aktywnej propozycji.",
    error: false,
  });
  const engineRef = React.useRef<ProposalEngine | null>(null);
  const graphsRef = React.useRef(new Map<string, ProposalDependencyGraph>());
  const expectedRevisionsRef = React.useRef(new Map<string, number>());

  if (!engineRef.current) engineRef.current = new ProposalEngine();

  React.useEffect(() => {
    if (!frameId && rootIds.length > 0) setFrameId(rootIds[0]!);
  }, [frameId, rootIds]);

  const persistDocument = React.useCallback(
    (next: Document) => {
      const history = commands.exportHistory();
      const points =
        typeof session.getNamedPoints === "function" ? session.getNamedPoints() : [];
      session.markDirty(next, history, points);
      void session.save();
    },
    [commands, session],
  );

  const engine = engineRef.current;
  const proposals = engine.listProposals();
  const pending = proposals.filter(
    (proposal) => proposal.status === "draft" || proposal.status === "review",
  );
  const active: Proposal | undefined = activeProposalId
    ? engine.getProposal(activeProposalId)
    : undefined;

  const propose = React.useCallback(async () => {
    const current = commands.getDocument();
    if (!frameId) {
      setStatus({ text: "Wybierz ramkę przed utworzeniem propozycji.", error: true });
      return;
    }
    setBusy(true);
    setStatus({ text: "Tworzę propozycję…", error: false });
    try {
      const activeEngine = engineRef.current!;
      const rawOperations = proposedOperations(current, frameId);
      const validation = validateOperationBatch(
        {
          schema_version: "1",
          document_id: current.manifest.document_id.value,
          commands: rawOperations.map((command, index) => ({
            id: `cmd-${index}`,
            command,
          })),
        },
        { expected_document_id: current.manifest.document_id.value },
      );
      if (!validation.ok) {
        const details = validation.error.issues
          .map((issue) => `${issue.index !== null ? `#${issue.index} ` : ""}${issue.code}`)
          .join(", ");
        setStatus({
          text: `Nie udało się utworzyć propozycji: ${validation.error.message}${details ? ` (${details})` : ""}`,
          error: true,
        });
        return;
      }
      const operations = validation.operations;
      const graphResult = buildProposalDependencyGraph(
        operations,
        collectExistingIds(current),
      );
      if (!graphResult.ok) {
        setStatus({
          text: `Nie udało się utworzyć propozycji: ${graphResult.error.message}`,
          error: true,
        });
        return;
      }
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
      const outcome = await composer.runJob(job.id, async ({ context }) => {
        const created = activeEngine.createProposal(current, operations, context);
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
      const created = proposalId ? activeEngine.getProposal(proposalId) : undefined;
      if (!created) {
        setStatus({ text: "Brak propozycji po zakończeniu zadania.", error: true });
        return;
      }
      graphsRef.current.set(created.id, graphResult.graph);
      expectedRevisionsRef.current.set(created.id, created.base_revision);
      setResolutions((prev) => {
        const next: Record<string, OperationResolution> = { ...prev };
        created.operations.forEach((_, index) => {
          next[`${created.id}:${index}`] = { status: "pending" };
        });
        return next;
      });
      setActiveProposalId(created.id);
      forceRender();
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
    if (!active) return;
    const activeEngine = engineRef.current!;
    const result = activeEngine.applyProposal(commands, active.id, "owner-1");
    if (!result.ok) {
      setStatus({ text: `Nie zatwierdzono: ${result.error.message}`, error: true });
      return;
    }
    const next = commands.getDocument();
    onDocumentChange(next);
    persistDocument(next);
    forceRender();
    setStatus({
      text: `Zatwierdzono propozycję ${active.id} w rewizji ${result.value.revision}.`,
      error: false,
    });
  }, [active, commands, onDocumentChange, persistDocument]);

  const reject = React.useCallback(() => {
    if (!active) return;
    const activeEngine = engineRef.current!;
    const result = activeEngine.rejectProposal(active.id);
    if (!result.ok) {
      setStatus({ text: `Nie odrzucono: ${result.error.message}`, error: true });
      return;
    }
    forceRender();
    setStatus({ text: `Odrzucono propozycję ${active.id}. Dokument bez zmian.`, error: false });
  }, [active]);

  const undo = React.useCallback(() => {
    if (!active) return;
    const activeEngine = engineRef.current!;
    const result = activeEngine.undoProposal(commands, active.id);
    if (!result.ok) {
      setStatus({ text: `Nie cofnięto: ${result.error.message}`, error: true });
      return;
    }
    const next = commands.getDocument();
    onDocumentChange(next);
    persistDocument(next);
    forceRender();
    setStatus({
      text: `Cofnięto propozycję ${active.id}. Nowa rewizja ${result.value.revision}.`,
      error: false,
    });
  }, [active, commands, onDocumentChange, persistDocument]);

  const dependenciesFor = (
    proposal: Proposal,
    index: number,
  ): number[] => {
    const graph = graphsRef.current.get(proposal.id);
    const node = graph?.nodes.find((entry) => entry.index === index);
    if (!graph || !node) return [];
    return node.depends_on
      .map((depId) => graph.nodes.find((entry) => entry.id === depId)?.index)
      .filter((depIndex): depIndex is number => depIndex !== undefined);
  };

  const acceptanceBlockReason = (proposal: Proposal, index: number): string | null => {
    const dependencies = dependenciesFor(proposal, index);
    for (const depIndex of dependencies) {
      const depResolution = resolutions[`${proposal.id}:${depIndex}`];
      const depStatus =
        depResolution?.status ??
        (proposal.status === "applied" ? "accepted" : proposal.status === "rejected" ? "rejected" : "pending");
      if (depStatus === "rejected") {
        return `Zablokowana: operacja ${depIndex + 1} została odrzucona.`;
      }
      if (depStatus !== "accepted") {
        return `Zablokowana: wymaga najpierw przyjęcia operacji ${depIndex + 1}.`;
      }
    }
    return null;
  };

  const acceptOperation = React.useCallback(
    (proposal: Proposal, index: number) => {
      const activeEngine = engineRef.current!;
      const operation = proposal.operations[index];
      if (!operation) return;
      const block = acceptanceBlockReason(proposal, index);
      if (block) {
        setStatus({ text: `Nie przyjęto operacji ${index + 1}: ${block}`, error: true });
        return;
      }
      const current = commands.getDocument();
      const currentRevision = commands.getRevision();
      const expected = expectedRevisionsRef.current.get(proposal.id) ?? proposal.base_revision;
      if (currentRevision !== expected) {
        setStatus({
          text: `Nie przyjęto operacji ${index + 1}: konflikt wersji (propozycja zbudowana na rewizji ${proposal.base_revision}, dokument ma ${currentRevision}). Utwórz nową propozycję.`,
          error: true,
        });
        return;
      }
      const singleId = `${proposal.id}-op-${index}-rev${currentRevision}`;
      const created = activeEngine.createProposal(current, [operation], proposal.context, singleId);
      if (!created.ok) {
        setStatus({
          text: `Nie przyjęto operacji ${index + 1}: ${created.error.message}`,
          error: true,
        });
        return;
      }
      const applied = activeEngine.applyProposal(commands, created.value.id, "owner-1");
      if (!applied.ok) {
        setStatus({
          text: `Nie przyjęto operacji ${index + 1}: ${applied.error.message}`,
          error: true,
        });
        return;
      }
      const next = commands.getDocument();
      onDocumentChange(next);
      persistDocument(next);
      const key = `${proposal.id}:${index}`;
      setResolutions((prev) => ({
        ...prev,
        [key]: { status: "accepted", singleProposalId: created.value.id },
      }));
      expectedRevisionsRef.current.set(proposal.id, applied.value.revision);
      forceRender();
      setStatus({
        text: `Przyjęto operację ${index + 1} propozycji ${proposal.id} jako jedną komendę (rewizja ${applied.value.revision}).`,
        error: false,
      });
    },
    [commands, onDocumentChange, persistDocument, resolutions],
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const acceptOperationHandler = acceptOperation;

  const undoOperation = React.useCallback(
    (proposal: Proposal, index: number) => {
      const key = `${proposal.id}:${index}`;
      const resolution = resolutions[key];
      if (!resolution?.singleProposalId) return;
      const activeEngine = engineRef.current!;
      const result = activeEngine.undoProposal(commands, resolution.singleProposalId);
      if (!result.ok) {
        setStatus({
          text: `Nie cofnięto operacji ${index + 1}: ${result.error.message}`,
          error: true,
        });
        return;
      }
      const next = commands.getDocument();
      onDocumentChange(next);
      persistDocument(next);
      setResolutions((prev) => ({
        ...prev,
        [key]: { status: "pending" },
      }));
      expectedRevisionsRef.current.set(proposal.id, result.value.revision);
      forceRender();
      setStatus({
        text: `Cofnięto operację ${index + 1} propozycji ${proposal.id}. Nowa rewizja ${result.value.revision}.`,
        error: false,
      });
    },
    [commands, onDocumentChange, persistDocument, resolutions],
  );

  const rejectOperation = React.useCallback(
    (proposal: Proposal, index: number) => {
      const key = `${proposal.id}:${index}`;
      const nextResolutions: Record<string, OperationResolution> = {
        ...resolutions,
        [key]: { status: "rejected" },
      };
      setResolutions(nextResolutions);
      const allRejected = proposal.operations.every(
        (_, opIndex) => nextResolutions[`${proposal.id}:${opIndex}`]?.status === "rejected",
      );
      if (allRejected && proposal.status !== "applied") {
        engineRef.current!.rejectProposal(proposal.id);
      }
      forceRender();
      setStatus({
        text: `Odrzucono operację ${index + 1} propozycji ${proposal.id}. Dokument bez zmian.`,
        error: false,
      });
    },
    [resolutions],
  );

  const hasOperationResolution = active
    ? active.operations.some((_, index) => {
        const resolution = resolutions[`${active.id}:${index}`];
        return resolution !== undefined && resolution.status !== "pending";
      })
    : false;
  const statusKind = active?.status ?? "brak";
  const canApprove =
    !busy &&
    active !== null &&
    (statusKind === "draft" || statusKind === "review") &&
    !hasOperationResolution;
  const canReject =
    !busy &&
    active !== null &&
    (statusKind === "draft" || statusKind === "review") &&
    !hasOperationResolution;
  const canUndo = !busy && active !== null && statusKind === "applied";
  const operationsEditable =
    !busy && active !== null && (statusKind === "draft" || statusKind === "review");

  return (
    <section className="lh-review-card lh-review-panel" data-testid="ai-approval" aria-label="Propozycje AI">
      <h3>Propozycje AI (tryb mock-local)</h3>
      <p>
        Deterministyczny podgląd lokalny (model: <code>mock-local</code>; nie wywołuje zewnętrznego dostawcy AI).
        Proponuje stałą zmianę koloru ramki na zielony; w dokumentach z tokenami dodaje też token
        akcentu i nowy węzeł z tym tokenem. Dokument zmienia się dopiero po zatwierdzeniu.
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
      <section aria-label="Oczekujące propozycje" data-testid="pending-proposals">
        <h4>Oczekujące propozycje ({pending.length})</h4>
        {pending.length === 0 ? (
          <p className="lh-hint" data-testid="pending-empty">
            Brak oczekujących propozycji.
          </p>
        ) : (
          <ul className="lh-pending-list">
            {pending.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="lh-link-button"
                  aria-pressed={item.id === activeProposalId}
                  data-testid="pending-proposal"
                  onClick={() => setActiveProposalId(item.id)}
                >
                  {item.id} · operacji: {item.operations.length} · rewizja bazowa: {item.base_revision}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      {active && (
        <div data-testid="ai-proposal" data-proposal-status={active.status}>
          <p>
            Propozycja: {active.id} · status: {active.status} · rewizja bazowa: {active.base_revision}
          </p>
          <p data-testid="ai-diff">
            Zmienione: {active.diff.modified_ids.map((id) => id.value).join(", ") || "brak"} · Ramki:{" "}
            {active.diff.affected_frame_ids.map((id) => id.value).join(", ") || "brak"}
          </p>
          <ol
            className="lh-proposal-ops"
            aria-label="Operacje propozycji"
            data-testid="proposal-operations"
          >
            {active.operations.map((operation, index) => {
              const key = `${active.id}:${index}`;
              const resolution = resolutions[key];
              const opStatus =
                resolution?.status ??
                (active.status === "applied"
                  ? "accepted"
                  : active.status === "rejected"
                    ? "rejected"
                    : active.status === "superseded"
                      ? "undone"
                      : "pending");
              const dependencies = dependenciesFor(active, index);
              const blockReason =
                operationsEditable && opStatus === "pending"
                  ? acceptanceBlockReason(active, index)
                  : null;
              const descriptionId = blockReason ? `op-block-${active.id}-${index}` : undefined;
              return (
                <li
                  key={key}
                  className="lh-proposal-op"
                  data-testid={`proposal-op-${index}`}
                  data-op-status={opStatus}
                >
                  <p className="lh-proposal-op-title">
                    <strong>Operacja {index + 1}:</strong> {describeOperation(operation)}
                  </p>
                  <p className="lh-proposal-op-meta">
                    Status: <span data-testid={`op-status-${index}`}>{opStatus}</span>
                    {dependencies.length > 0
                      ? ` · Zależy od: ${dependencies.map((depIndex) => `operacja ${depIndex + 1}`).join(", ")}`
                      : ""}
                  </p>
                  {blockReason && (
                    <p id={descriptionId} className="lh-hint" data-testid={`op-blocked-${index}`}>
                      {blockReason}
                    </p>
                  )}
                  {operationsEditable && opStatus === "pending" && (
                    <div className="lh-editor-actions">
                      <Button
                        variant="primary"
                        size="compact"
                        disabled={blockReason !== null}
                        aria-describedby={descriptionId}
                        onClick={() => acceptOperationHandler(active, index)}
                      >
                        Zatwierdź operację {index + 1}
                      </Button>
                      <Button
                        variant="ghost"
                        size="compact"
                        onClick={() => rejectOperation(active, index)}
                      >
                        Odrzuć operację {index + 1}
                      </Button>
                    </div>
                  )}
                  {operationsEditable && opStatus === "accepted" && resolution?.singleProposalId && (
                    <div className="lh-editor-actions">
                      <Button
                        variant="ghost"
                        size="compact"
                        onClick={() => undoOperation(active, index)}
                      >
                        Cofnij operację {index + 1}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>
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

/* -------------------------------------------------------------------------- */
/* Connections: local model profile (AI01); cloud providers stay disabled     */
/* -------------------------------------------------------------------------- */

function LocalModelConnections() {
  const [name, setName] = React.useState("");
  const [endpoint, setEndpoint] = React.useState("");
  const [model, setModel] = React.useState("");
  const [allowText, setAllowText] = React.useState("");
  const [profile, setProfile] = React.useState<LocalModelProfile | null>(null);
  const [capabilities, setCapabilities] = React.useState<LocalModelCapabilities | null>(null);
  const [status, setStatus] = React.useState<"idle" | "loading" | "ready" | "error">("idle");
  const [error, setError] = React.useState<string | null>(null);
  const logRef = React.useRef<ProviderConnectionLog | null>(null);
  if (!logRef.current) logRef.current = new ProviderConnectionLog();
  const [logEntries, setLogEntries] = React.useState<ConnectionLogEntry[]>([]);

  const refreshLog = React.useCallback(() => {
    setLogEntries(logRef.current!.list());
  }, []);

  const detect = React.useCallback(async (nextProfile: LocalModelProfile) => {
    setStatus("loading");
    setError(null);
    try {
      const result = await detectLocalModelCapabilities(nextProfile, { log: logRef.current! });
      setCapabilities(result);
      setStatus("ready");
    } catch (cause) {
      const code = cause instanceof ProviderError ? cause.code : undefined;
      const message = cause instanceof Error ? cause.message : String(cause);
      setError(`${code ? `[${code}] ` : ""}${message}`);
      setStatus("error");
    } finally {
      refreshLog();
    }
  }, [refreshLog]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedName = name.trim();
    const trimmedModel = model.trim();
    const allowed = allowText
      .split(/[,\s]+/)
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0);
    const id =
      trimmedName
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-")
        .replace(/^-+|-+$/g, "") || "local-profile";
    const nextProfile: LocalModelProfile = {
      id,
      name: trimmedName || "Local model",
      endpoint: endpoint.trim(),
      model: trimmedModel,
      allowed_addresses: allowed,
    };
    const validation = validateLocalEndpoint(nextProfile);
    if (!validation.ok) {
      setStatus("error");
      setError(
        `${validation.code ?? "LOCAL_ENDPOINT_NOT_ALLOWED"}: ${validation.message ?? "Nieprawidłowy profil lokalny."}`,
      );
      return;
    }
    if (!trimmedModel) {
      setStatus("error");
      setError("Podaj nazwę modelu lokalnego.");
      return;
    }
    setProfile(nextProfile);
    setCapabilities(null);
    void detect(nextProfile);
  };

  return (
    <article className="lh-setting-card" aria-labelledby="local-model-heading" data-testid="local-model">
      <h3 id="local-model-heading">Local model (loopback only)</h3>
      <p>
        Profil lokalnego modelu z jawnym adresem pętli zwrotnej i jawną allowlistą (AI01). Aplikacja
        łączy się wyłącznie z adresem z allowlisty i nie wywołuje dostawców w chmurze.
      </p>
      <form className="lh-local-form" onSubmit={submit}>
        <div className="lh-inspector-field">
          <label htmlFor="local-name">Nazwa profilu</label>
          <input
            id="local-name"
            className="lh-inspector-input"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            placeholder="Mój model lokalny"
          />
        </div>
        <div className="lh-inspector-field">
          <label htmlFor="local-endpoint">Adres endpointu (loopback)</label>
          <input
            id="local-endpoint"
            className="lh-inspector-input"
            value={endpoint}
            onChange={(event) => setEndpoint(event.currentTarget.value)}
            placeholder="http://127.0.0.1:11434/v1"
          />
        </div>
        <div className="lh-inspector-field">
          <label htmlFor="local-model-name">Model</label>
          <input
            id="local-model-name"
            className="lh-inspector-input"
            value={model}
            onChange={(event) => setModel(event.currentTarget.value)}
            placeholder="qwen2.5-coder"
          />
        </div>
        <div className="lh-inspector-field">
          <label htmlFor="local-allowlist">Allowlista adresów (przecinki)</label>
          <input
            id="local-allowlist"
            className="lh-inspector-input"
            value={allowText}
            onChange={(event) => setAllowText(event.currentTarget.value)}
            placeholder="127.0.0.1:11434"
          />
        </div>
        <Button type="submit" variant="primary" size="compact" disabled={status === "loading"}>
          Dodaj profil i wykryj możliwości
        </Button>
      </form>
      {status === "loading" && (
        <p role="status" data-testid="local-model-loading" className="lh-inspector-status">
          Wykrywam możliwości lokalnego modelu…
        </p>
      )}
      {error && (
        <p role="alert" data-testid="local-model-error" className="lh-inspector-status lh-inspector-status--error">
          {error}
        </p>
      )}
      {profile && (
        <p data-testid="local-profile" className="lh-inspector-hint">
          Profil: {profile.name} ({profile.id}) · endpoint {profile.endpoint} · model {profile.model} ·
          allowlista: {profile.allowed_addresses.join(", ")}
        </p>
      )}
      {capabilities && (
        <div data-testid="local-capabilities" className="lh-capabilities">
          <h4>Wykryte możliwości ({capabilities.detected_from})</h4>
          <dl className="lh-capability-list">
            <div>
              <dt>Model</dt>
              <dd>{capabilities.model}</dd>
            </div>
            <div>
              <dt>Tekst</dt>
              <dd>{capabilities.supports_text ? "obsługiwany" : "niedostępny"}</dd>
            </div>
            <div>
              <dt>Obrazy</dt>
              <dd>
                {capabilities.supports_images
                  ? "obsługiwane"
                  : "zablokowane przed wysłaniem (brak obsługi obrazów)"}
              </dd>
            </div>
            <div>
              <dt>Wejścia</dt>
              <dd>{capabilities.media_inputs.join(", ")}</dd>
            </div>
            <div>
              <dt>Kontekst</dt>
              <dd>{capabilities.max_context_tokens ?? "nieznany"} tokenów</dd>
            </div>
            <div>
              <dt>Narzędzia</dt>
              <dd>{capabilities.tools.join(", ")}</dd>
            </div>
            <div>
              <dt>Strumień / anulowanie</dt>
              <dd>
                {capabilities.streaming ? "tak" : "nie"} / {capabilities.cancel ? "tak" : "nie"}
              </dd>
            </div>
          </dl>
        </div>
      )}
      <section aria-label="Rejestr połączeń" data-testid="connection-log-section">
        <h4>Rejestr połączeń</h4>
        <Button
          variant="ghost"
          size="compact"
          disabled={logEntries.length === 0}
          onClick={() => {
            logRef.current!.clear();
            refreshLog();
          }}
        >
          Wyczyść rejestr
        </Button>
        {logEntries.length === 0 ? (
          <p data-testid="connection-log-empty" className="lh-hint">
            Brak wpisów rejestru połączeń.
          </p>
        ) : (
          <ol data-testid="connection-log" className="lh-connection-log">
            {logEntries.map((entry) => (
              <li key={entry.seq} data-testid={`log-entry-${entry.seq}`} data-outcome={entry.outcome}>
                <code>#{entry.seq}</code> {entry.action} · {entry.outcome} · {entry.kind} ·{" "}
                {entry.endpoint} · {entry.duration_ms} ms
                {entry.reason ? ` · ${entry.reason}` : ""}
              </li>
            ))}
          </ol>
        )}
      </section>
    </article>
  );
}

export const SettingsConnections: React.FC = () => {
  return (
    <div className="lh-route lh-settings">
      <h1>Connections</h1>
      <p className="lh-subtitle">Provider status, credentials, and MCP tool scopes.</p>
      <div className="lh-settings-list">
        <article className="lh-setting-card">
          <h3>Custom provider (cloud — wyłączony)</h3>
          <p>Zewnętrzny dostawca AI w chmurze. Wyłączony w lokalnej wersji alpha; aplikacja nie wywołuje dostawców chmury.</p>
          <p id="connections-provider-reason" className="lh-hint">
            Niedostępne w lokalnej wersji alpha (dostawcy chmury są wyłączeni; brak magazynu poświadczeń dostawcy AI).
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
        <LocalModelConnections />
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
