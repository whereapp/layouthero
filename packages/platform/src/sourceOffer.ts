// AGPL deployment source offer — SE02 (M5-03).
// Links a deployed image/artifact to the exact source revision, local changes,
// build scripts and instructions, with a visible public link. Missing required
// source files block publication; after a rollback the link resolves to the
// previous artifact's offer. No hosting is performed here — the offer is the
// record a deployment must publish (AGPL §13).

export interface SourceOfferInput {
  deploymentId: string;
  version: string;
  /** sha256 (or equivalent digest) of the deployed image/artifact. */
  imageDigest: string;
  /** Exact git commit SHA of the deployed source, including modifications. */
  sourceCommit: string;
  /** Public repository base URL, e.g. https://github.com/whereapp/layouthero */
  sourceBaseUrl: string;
  /** Optional patch carrying local modifications relative to the commit. */
  localChangesPatchUrl?: string;
}

export interface SourceOffer {
  deploymentId: string;
  version: string;
  imageDigest: string;
  sourceCommit: string;
  sourceTreeUrl: string;
  sourceArchiveUrl: string;
  buildScriptPath: string;
  buildInstructionsPath: string;
  licensePath: string;
  noticesPath: string;
  localChangesPatchUrl: string | null;
  /** Sources are downloadable anonymously without payment (AGPL §13). */
  access: "public-free";
}

/** Files that must exist in the source archive before publication is allowed. */
export const REQUIRED_SOURCE_FILES: readonly string[] = [
  "package.json",
  "pnpm-lock.yaml",
  "Cargo.lock",
  "LICENSE",
  "LICENSING.md",
  "README.md",
  "scripts/se02/source-build-drill.mjs",
];

export function createSourceOffer(input: SourceOfferInput): SourceOffer {
  const base = input.sourceBaseUrl.replace(/\/+$/, "");
  return {
    deploymentId: input.deploymentId,
    version: input.version,
    imageDigest: input.imageDigest,
    sourceCommit: input.sourceCommit,
    sourceTreeUrl: `${base}/tree/${input.sourceCommit}`,
    sourceArchiveUrl: `${base}/archive/${input.sourceCommit}.tar.gz`,
    buildScriptPath: "scripts/se02/source-build-drill.mjs",
    buildInstructionsPath: "README.md#development",
    licensePath: "LICENSE",
    noticesPath: "LICENSING.md",
    localChangesPatchUrl: input.localChangesPatchUrl ?? null,
    access: "public-free",
  };
}

export type SourceGateCode = "OPEN" | "BLOCKED";

export interface SourcePublicationGate {
  gate: SourceGateCode;
  missing: string[];
}

/** Missing source files block publication of the deployment. */
export function evaluateSourcePublicationGate(
  offer: SourceOffer,
  presentFiles: ReadonlySet<string>,
): SourcePublicationGate {
  const missing = REQUIRED_SOURCE_FILES.filter((file) => !presentFiles.has(file));
  if (!offer.sourceCommit || !/^[0-9a-f]{7,40}$/.test(offer.sourceCommit)) {
    missing.push("exact sourceCommit SHA");
  }
  if (!offer.imageDigest) missing.push("imageDigest");
  return { gate: missing.length === 0 ? "OPEN" : "BLOCKED", missing };
}

/** Visible link markup for the deployed version's sources. */
export function sourceLinkMarkup(offer: SourceOffer): string {
  const shortSha = offer.sourceCommit.slice(0, 12);
  return `<a href="${offer.sourceTreeUrl}" rel="noopener noreferrer" target="_blank">Kod źródłowy tej wersji (AGPL-3.0-only): ${shortSha}</a>`;
}

export interface DeploymentHistory {
  deploy(offer: SourceOffer): void;
  /** Roll back to the previous deployment; the link then points at its artifact. */
  rollback(): SourceOffer | null;
  activeOffer(): SourceOffer | null;
  /** Visible source link of the ACTIVE deployment (previous artifact after rollback). */
  sourceLink(): string | null;
  deployments(): SourceOffer[];
}

export function createDeploymentHistory(): DeploymentHistory {
  const history: SourceOffer[] = [];
  let activeIndex = -1;
  return {
    deploy(offer) {
      history.push(offer);
      activeIndex = history.length - 1;
    },
    rollback() {
      if (activeIndex <= 0) return null;
      activeIndex -= 1;
      return history[activeIndex]!;
    },
    activeOffer() {
      return activeIndex >= 0 ? history[activeIndex]! : null;
    },
    sourceLink() {
      const active = activeIndex >= 0 ? history[activeIndex]! : null;
      return active ? active.sourceTreeUrl : null;
    },
    deployments() {
      return [...history];
    },
  };
}
