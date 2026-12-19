// Privacy data-flow register and sharing gate — SE06 (M5-03).
// Maps local data, optional provider requests, logs, copies, purposes and
// retention. Every category must name a recipient, a verifiable basis and a
// deletion path. Unknown or disabled flows are blocked BEFORE any sharing.
// Policy text (privacy policy) lives in docs/security/privacy-data-flows.md
// and remains DRAFT pending maintainer/legal approval.

export type DataFlowCategory =
  | "local-project"
  | "local-secrets"
  | "provider-request"
  | "diagnostics"
  | "logs"
  | "backups"
  | "telemetry";

export interface DataFlowRecord {
  id: string;
  category: DataFlowCategory;
  description: string;
  /** Who receives the data ("none — local only" for local flows). */
  recipient: string;
  purpose: string;
  /** Basis for processing and how a reviewer can verify it. */
  legalBasisVerification: string;
  retention: string;
  /** How deletion is realized (concrete mechanism). */
  deletion: string;
  enabledByDefault: boolean;
  optional: boolean;
}

const REQUIRED_TEXT_FIELDS = [
  "recipient",
  "purpose",
  "legalBasisVerification",
  "retention",
  "deletion",
] as const;

export function validateFlowRecord(record: DataFlowRecord): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!record.id) missing.push("id");
  if (!record.category) missing.push("category");
  for (const field of REQUIRED_TEXT_FIELDS) {
    const value = record[field];
    if (typeof value !== "string" || value.trim().length === 0) missing.push(field);
  }
  return { ok: missing.length === 0, missing };
}

/** The actual data flows of the local-first editor at this revision. */
export function defaultDataFlowRegister(): DataFlowRecord[] {
  return [
    {
      id: "local-project",
      category: "local-project",
      description: "Project documents, assets and history in browser IndexedDB (v2) / local files.",
      recipient: "none — local only",
      purpose: "Editing and persisting the user's own designs.",
      legalBasisVerification:
        "Local processing of user's own content; verify by inspecting IndexedDB stores and storage/indexedDbRepository.ts (no network sync in local mode).",
      retention: "Until the user deletes the project or clears browser storage.",
      deletion: "Project delete in the project switcher; storage layer removes document, assets and history keys.",
      enabledByDefault: true,
      optional: false,
    },
    {
      id: "local-secrets",
      category: "local-secrets",
      description: "User-provided provider credentials, AES-GCM-256 encrypted in local storage.",
      recipient: "none — local only",
      purpose: "Authenticate optional provider requests the user configures.",
      legalBasisVerification:
        "User consent by entering the credential; verify via packages/secrets store (encryptedValue only, no plaintext at rest).",
      retention: "Until revoked, expired or deleted by the user.",
      deletion: "SecretStore.delete(id) / deleteByScope('project'|'endpoint', …); revocation makes value unrecoverable.",
      enabledByDefault: true,
      optional: true,
    },
    {
      id: "provider-request",
      category: "provider-request",
      description: "Optional requests to a user-configured AI provider endpoint (context excerpts).",
      recipient: "User-configured provider endpoint only (allowlisted per profile).",
      purpose: "AI assistance explicitly requested by the user.",
      legalBasisVerification:
        "Explicit user opt-in per session/profile; verify via endpoint checker + secret scope + consent gate (SE11). No default provider.",
      retention: "Governed by the chosen provider's policy (external); local copies kept only in session history.",
      deletion: "Revoke/delete the endpoint secret; clear session history; provider-side deletion per provider policy.",
      enabledByDefault: false,
      optional: true,
    },
    {
      id: "diagnostics",
      category: "diagnostics",
      description: "Crash diagnostics stored locally; redacted report only after explicit consent (SE07).",
      recipient: "none by default; maintainer endpoint only after explicit consent.",
      purpose: "Fix crashes the user chooses to report.",
      legalBasisVerification:
        "Consent recorded per report; verify via crash report builder consent state and redacted preview (SE07 tests).",
      retention: "Local queue until sent, cancelled or consent withdrawn (withdrawal deletes pending sends).",
      deletion: "Cancel report / withdraw consent removes pending payloads from the queue.",
      enabledByDefault: false,
      optional: true,
    },
    {
      id: "logs",
      category: "logs",
      description: "Local session/operation logs; self-host nginx access_log off by default.",
      recipient: "none — local only",
      purpose: "Debugging and undo/audit history on the user's machine.",
      legalBasisVerification:
        "Local-only processing; verify QUALITY.md self-host config (access_log off) and absence of telemetry calls.",
      retention: "Session lifetime; operation journal bounded per RS02/RS05 compaction.",
      deletion: "Clearing browser storage / deleting the local log files removes them.",
      enabledByDefault: true,
      optional: false,
    },
    {
      id: "backups",
      category: "backups",
      description: "Local backup copies created before migrations and restore drills.",
      recipient: "none — local only",
      purpose: "Recovery from failed migrations or corrupted imports.",
      legalBasisVerification:
        "Local recovery copies of the user's own data; verify migrateWithBackup and restore-drill evidence (C5-02).",
      retention: "Until superseded or removed by the user.",
      deletion: "Backup files are ordinary local files; deleting them removes the copy.",
      enabledByDefault: true,
      optional: false,
    },
    {
      id: "telemetry",
      category: "telemetry",
      description: "No analytics or usage telemetry is collected or sent at this revision.",
      recipient: "none — flow absent",
      purpose: "Not applicable (no telemetry).",
      legalBasisVerification:
        "Verify by absence of telemetry endpoints in the codebase and default-off network policy; any future flow must be registered before shipping.",
      retention: "Not applicable.",
      deletion: "Not applicable (nothing collected).",
      enabledByDefault: false,
      optional: true,
    },
  ];
}

export interface FlowShareDecision {
  allowed: boolean;
  reason: string;
}

export interface DataFlowGate {
  /** Unknown flows are disabled before sharing; disabled flows never share. */
  canShare(flowId: string): boolean;
  share(flowId: string): FlowShareDecision;
  setEnabled(flowId: string, enabled: boolean): { ok: boolean; reason?: string };
  registerFlow(record: DataFlowRecord): { ok: boolean; missing?: string[] };
  flows(): DataFlowRecord[];
  /** Per-category review: recipient, verifiable basis, deletion path. */
  reviewReport(): Array<{
    category: DataFlowCategory;
    recipient: string;
    legalBasisVerification: string;
    deletion: string;
    enabled: boolean;
  }>;
}

export function createDataFlowGate(initial: DataFlowRecord[] = defaultDataFlowRegister()): DataFlowGate {
  const flows = new Map<string, DataFlowRecord>();
  const enabled = new Map<string, boolean>();
  for (const record of initial) {
    const validation = validateFlowRecord(record);
    if (!validation.ok) {
      throw new Error(`invalid data flow record ${record.id}: missing ${validation.missing.join(", ")}`);
    }
    flows.set(record.id, record);
    enabled.set(record.id, record.enabledByDefault);
  }
  return {
    canShare(flowId) {
      return flows.has(flowId) && enabled.get(flowId) === true;
    },
    share(flowId) {
      if (!flows.has(flowId)) {
        return { allowed: false, reason: `unknown data flow '${flowId}' is disabled before sharing` };
      }
      if (enabled.get(flowId) !== true) {
        return { allowed: false, reason: `data flow '${flowId}' is disabled` };
      }
      return { allowed: true, reason: "registered and enabled" };
    },
    setEnabled(flowId, value) {
      if (!flows.has(flowId)) return { ok: false, reason: `unknown data flow '${flowId}'` };
      enabled.set(flowId, value);
      return { ok: true };
    },
    registerFlow(record) {
      const validation = validateFlowRecord(record);
      if (!validation.ok) return { ok: false, missing: validation.missing };
      flows.set(record.id, record);
      enabled.set(record.id, record.enabledByDefault);
      return { ok: true };
    },
    flows() {
      return Array.from(flows.values());
    },
    reviewReport() {
      return Array.from(flows.values()).map((record) => ({
        category: record.category,
        recipient: record.recipient,
        legalBasisVerification: record.legalBasisVerification,
        deletion: record.deletion,
        enabled: enabled.get(record.id) === true,
      }));
    },
  };
}
