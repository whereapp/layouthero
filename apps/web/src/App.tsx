import * as React from "react";
import { BrowserRouter, Link, Routes, Route, Navigate, matchPath, useLocation } from "react-router-dom";
import { Shell } from "./components/Shell";
import { HelpDrawer, type HelpTutorialControls } from "./components/HelpDrawer";
import { OnboardingHints, type TutorialPanelProps } from "./components/OnboardingHints";
import { Projects, NewProject } from "./routes/Projects";
import { Plan } from "./routes/Plan";
import { Explore } from "./routes/Explore";
import { ProjectDesign } from "./routes/ProjectDesign";
import { Review } from "./routes/Review";
import { Deliver } from "./routes/Deliver";
import { SettingsConnections, SettingsPreferences } from "./routes/Review";
import { DocumentStore } from "@layouthero/core";
import { createCheckpointRepository, createProjectSession, type ProjectStorageSession } from "./storage/index";
import { LocalProjectContext, type LocalProject } from "./components/LocalProjectContext";
import { OfflineBanner } from "./components/OfflineBanner";
import { ViewErrorBoundary, ViewFaultProbe } from "./components/ViewErrorBoundary";
import { StorageCompatibilityBanner, StorageEditingGate, useStorageCapabilityState } from "./components/StorageCompatibilityBanner";
import { editingGate } from "./storage/storageCapabilityStore";
import { modifierLabel } from "./editor/commands";
import { resolveTheme, updatePreferences, usePreferences } from "./preferences";
import {
  TUTORIAL_STEPS,
  advanceTutorialRecord,
  currentTutorialStep,
  isTutorialVisible,
  pauseTutorialRecord,
  readTutorialRecord,
  resumeTutorialRecord,
  saveTutorialRecord,
  skipTutorialRecord,
} from "./tutorial";

const DEFAULT_PROJECT = { name: "Project", branch: "main" };

type ProjectLoad =
  | { id: string; value: LocalProject }
  | { id: string; error: string };

function Workspace({ theme, onThemeToggle, onOpenHelp, tutorial }: {
  theme: "light" | "dark";
  onThemeToggle: () => void;
  onOpenHelp?: () => void;
  tutorial?: TutorialPanelProps | null;
}) {
  const id = matchPath("/p/:projectId/*", useLocation().pathname)?.params.projectId;
  const capability = useStorageCapabilityState();
  const gate = editingGate(capability);
  const [load, setLoad] = React.useState<ProjectLoad | null>(null);

  React.useEffect(() => {
    if (!id) {
      setLoad(null);
      return;
    }
    if (gate !== "ready") return;
    const repository = createCheckpointRepository();
    let active = true;
    let session: ProjectStorageSession | undefined;
    const warnIfUnsaved = (event: BeforeUnloadEvent) => {
      if (!session?.getState()?.dirty) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warnIfUnsaved);
    void repository.open(id).then((result) => {
      if (!active) return;
      if (result.ok) {
        const opened = result.value;
        session = createProjectSession({
          repository,
          projectId: id,
          initialProject: opened,
        });
        setLoad({
          id,
          value: {
            opened,
            commands: new DocumentStore({
              document: opened.document,
              history: opened.history ?? undefined,
            }),
            session,
          },
        });
      } else {
        setLoad({
          id,
          error: result.error.code === "NOT_FOUND"
            ? "Projekt nie został znaleziony."
            : "Nie udało się otworzyć projektu z lokalnego magazynu.",
        });
      }
    });
    return () => {
      active = false;
      window.removeEventListener("beforeunload", warnIfUnsaved);
      const closingSession = session;
      if (closingSession?.getState()?.dirty) {
        const finishClose = () => {
          closingSession.dispose();
          return repository.close();
        };
        void closingSession.save().then(finishClose, finishClose);
      } else {
        closingSession?.dispose();
        void repository.close();
      }
    };
  }, [id, gate]);

  const current = id && load?.id === id ? load : null;
  const opened = current && "value" in current ? current.value : null;
  const header = opened ? { id, name: opened.opened.title, branch: "main" } : DEFAULT_PROJECT;

  return (
    <LocalProjectContext.Provider value={opened}>
      <Shell project={header} theme={theme} onThemeToggle={onThemeToggle} onOpenHelp={onOpenHelp}>
        {opened && tutorial ? (
          <OnboardingHints modifierLabel={modifierLabel()} onDismiss={() => {}} tutorial={tutorial} />
        ) : null}
        {id && gate !== "ready" ? (
          <StorageEditingGate />
        ) : id && !opened ? (
          current && "error" in current ? (
            <div className="lh-route">
              <p role="alert">{current.error}</p>
              <Link to="/projects">Wróć do projektów</Link>
            </div>
          ) : <p role="status">Otwieranie projektu…</p>
        ) : (
          <Routes>
            <Route path="/" element={<Navigate to="/projects" replace />} />
            <Route path="/projects" element={<Projects />} />
            <Route path="/projects/new" element={<StorageEditingGate><NewProject /></StorageEditingGate>} />
            <Route path="/p/:projectId" element={<Navigate to="plan" replace />} />
            <Route path="/p/:projectId/plan" element={<StorageEditingGate><Plan /></StorageEditingGate>} />
            <Route path="/p/:projectId/explore" element={<StorageEditingGate><Explore /></StorageEditingGate>} />
            <Route path="/p/:projectId/design/:pageId" element={<StorageEditingGate><ProjectDesign /></StorageEditingGate>} />
            <Route path="/p/:projectId/review" element={<StorageEditingGate><Review /></StorageEditingGate>} />
            <Route path="/p/:projectId/deliver" element={<StorageEditingGate><Deliver /></StorageEditingGate>} />
            <Route path="/settings/connections" element={<SettingsConnections />} />
            <Route path="/settings/preferences" element={<SettingsPreferences />} />
            <Route path="*" element={<Navigate to="/projects" replace />} />
          </Routes>
        )}
      </Shell>
    </LocalProjectContext.Provider>
  );
}

function AppContent() {
  const preferences = usePreferences();
  const theme = resolveTheme(preferences.theme);
  const location = useLocation();
  const projectId = matchPath("/p/:projectId/*", location.pathname)?.params.projectId ?? null;
  const [helpDrawerOpen, setHelpDrawerOpen] = React.useState(false);
  const [, refreshTutorial] = React.useReducer((count: number) => count + 1, 0);

  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.body.classList.toggle("dark", theme === "dark");
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.themePreference = preferences.theme;
    document.documentElement.dataset.density = preferences.density;
  }, [preferences, theme]);

  const tutorialRecord = projectId ? readTutorialRecord(projectId) : null;
  const tutorialStepIndex = currentTutorialStep(tutorialRecord);
  const tutorialVisible = projectId !== null && isTutorialVisible(tutorialRecord);
  const activeStep = TUTORIAL_STEPS[tutorialStepIndex] ?? TUTORIAL_STEPS[0]!;

  const tutorialPanel = tutorialVisible && projectId
    ? {
        step: tutorialStepIndex,
        totalSteps: TUTORIAL_STEPS.length,
        title: activeStep.title,
        body: activeStep.body,
        onNext: () => {
          saveTutorialRecord(projectId, advanceTutorialRecord(tutorialRecord));
          refreshTutorial();
        },
        onPause: () => {
          saveTutorialRecord(projectId, pauseTutorialRecord(tutorialStepIndex));
          refreshTutorial();
        },
        onSkip: () => {
          saveTutorialRecord(projectId, skipTutorialRecord());
          refreshTutorial();
        },
      }
    : null;

  const helpTutorial: HelpTutorialControls | null = projectId
    ? {
        status: tutorialRecord ? tutorialRecord.status : "not-started",
        step: tutorialStepIndex,
        totalSteps: TUTORIAL_STEPS.length,
        onResume: () => {
          saveTutorialRecord(projectId, resumeTutorialRecord(tutorialRecord));
          refreshTutorial();
          setHelpDrawerOpen(false);
        },
      }
    : null;

  const handleThemeToggle = () => {
    updatePreferences({ theme: theme === "dark" ? "light" : "dark" });
  };

  return (
    <>
      <OfflineBanner />
      <StorageCompatibilityBanner />
      <Workspace
        theme={theme}
        onThemeToggle={handleThemeToggle}
        onOpenHelp={() => setHelpDrawerOpen(true)}
        tutorial={tutorialPanel}
      />
      {helpDrawerOpen && (
        <HelpDrawer
          isOpen={helpDrawerOpen}
          onClose={() => setHelpDrawerOpen(false)}
          tutorial={helpTutorial}
        />
      )}
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <ViewErrorBoundary scope="shell" label="Powłoka aplikacji">
        <ViewFaultProbe scope="shell" />
        <AppContent />
      </ViewErrorBoundary>
    </BrowserRouter>
  );
}
