import * as React from "react";

// SE02 — visible source link (AGPL §13). A deployment sets VITE_SOURCE_OFFER_URL
// to the exact deployed revision's source tree; without it the link falls back
// to the public repository. The release source offer record
// (@layouthero/platform sourceOffer) carries the exact SHA, archive and build
// instructions for the deployed version.
const REPOSITORY_URL = "https://github.com/whereapp/layouthero";

export function sourceOfferUrl(): string {
  const configured = import.meta.env.VITE_SOURCE_OFFER_URL;
  if (typeof configured === "string" && configured.startsWith("https://")) {
    return configured;
  }
  return REPOSITORY_URL;
}

export const SourceLink: React.FC = () => (
  <a
    className="lh-help-source-link"
    href={sourceOfferUrl()}
    target="_blank"
    rel="noopener noreferrer"
  >
    Kod źródłowy (AGPL-3.0-only)
  </a>
);

SourceLink.displayName = "SourceLink";
