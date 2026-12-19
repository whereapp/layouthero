import * as React from "react";
import {
  projectThumbnailKey,
  type ProjectThumbnailState,
  type ProjectThumbnailSummary,
} from "./useProjectThumbnails.ts";

function unavailableLabel(state: Extract<ProjectThumbnailState, { status: "unavailable" }>): string {
  switch (state.reason) {
    case "empty":
      return "Pusta strona";
    case "stale":
      return "Nieaktualny podgląd";
    default:
      return "Podgląd niedostępny";
  }
}

export const ProjectThumbnail: React.FC<{
  summary: ProjectThumbnailSummary;
  state?: ProjectThumbnailState;
}> = ({ summary, state }) => {
  const status = state?.status ?? "loading";
  const key = projectThumbnailKey(summary);
  const baseLabel = `projektu ${summary.title}, rewizja dokumentu ${summary.documentRevision}`;

  return (
    <div
      className="lh-project-preview"
      data-testid="project-thumbnail"
      data-thumbnail-key={key}
      data-thumbnail-status={status}
      data-thumbnail-reason={state?.status === "unavailable" ? state.reason : undefined}
      data-thumbnail-width={state?.status === "ready" ? state.width : undefined}
      data-thumbnail-height={state?.status === "ready" ? state.height : undefined}
      aria-busy={status === "loading" ? true : undefined}
    >
      {state?.status === "ready" ? (
        <img
          className="lh-project-thumbnail-image"
          data-testid="project-thumbnail-image"
          src={state.src}
          width={state.width}
          height={state.height}
          alt={`Podgląd pierwszego ekranu ${baseLabel}`}
          draggable={false}
        />
      ) : state?.status === "unavailable" ? (
        <span
          className="lh-project-preview-state"
          role="img"
          aria-label={`${unavailableLabel(state)} — ${baseLabel}: ${state.message}`}
          title={state.message}
          data-testid="project-thumbnail-unavailable"
        >
          {unavailableLabel(state)}
        </span>
      ) : (
        <span
          className="lh-project-preview-state"
          role="img"
          aria-label={`Generowanie podglądu ${baseLabel}`}
          data-testid="project-thumbnail-loading"
        >
          Generowanie podglądu…
        </span>
      )}
    </div>
  );
};
