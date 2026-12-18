import * as React from "react";
import { BrowserRouter, Link, Routes, Route, Navigate, useMatch } from "react-router-dom";
import { Shell } from "./components/Shell";
import { OnboardingHints } from "./components/OnboardingHints";
import { HelpDrawer } from "./components/HelpDrawer";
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
import { modifierLabel } from "./editor/commands";

const DEFAULT_PROJECT = { name: "Project", branch: "main" };

type ProjectLoad =
  | { id: string; value: LocalProject }
  | { id: string; error: string };

function Workspace({ theme, onThemeToggle, onOpenHelp }: {
  theme: "light" | "dark";
  onThemeToggle: () => void;
  onOpenHelp?: () => void;
}) {
  const id = useMatch("/p/:projectId/*")?.params.projectId;
  const [load, setLoad] = React.useState<ProjectLoad | null>(null);

  React.useEffect(() => {
    if (!id) {
      setLoad(null);
      return;
    }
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
          autosaveDebounceMs: null,
        });
        setLoad({ id, value: { opened, commands: new DocumentStore({ document: opened.document }), session } });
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
  }, [id]);

  const current = id && load?.id === id ? load : null;
  const opened = current && "value" in current ? current.value : null;
  const header = opened ? { id, name: opened.opened.title, branch: "main" } : DEFAULT_PROJECT;

  return (
    <LocalProjectContext.Provider value={opened}>
      <Shell project={header} theme={theme} onThemeToggle={onThemeToggle} onOpenHelp={onOpenHelp}>
        {id && !opened ? (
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
            <Route path="/projects/new" element={<NewProject />} />
            <Route path="/p/:projectId" element={<Navigate to="plan" replace />} />
            <Route path="/p/:projectId/plan" element={<Plan />} />
            <Route path="/p/:projectId/explore" element={<Explore />} />
            <Route path="/p/:projectId/design/:pageId" element={<ProjectDesign />} />
            <Route path="/p/:projectId/review" element={<Review />} />
            <Route path="/p/:projectId/deliver" element={<Deliver />} />
            <Route path="/settings/connections" element={<SettingsConnections />} />
            <Route path="/settings/preferences" element={<SettingsPreferences />} />
            <Route path="*" element={<Navigate to="/projects" replace />} />
          </Routes>
        )}
      </Shell>
      <OnboardingHints modifierLabel={modifierLabel()} onDismiss={() => {}} />
    </LocalProjectContext.Provider>
  );
}

export default function App() {
  const [theme, setTheme] = React.useState<"light" | "dark">("light");
  const [helpDrawerOpen, setHelpDrawerOpen] = React.useState(false);

  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.body.classList.toggle("dark", theme === "dark");
  }, [theme]);

  return (
    <BrowserRouter>
      <Workspace
        theme={theme}
        onThemeToggle={() => setTheme((current) => current === "light" ? "dark" : "light")}
        onOpenHelp={() => setHelpDrawerOpen(true)}
      />
      {helpDrawerOpen && (
        <HelpDrawer isOpen={helpDrawerOpen} onClose={() => setHelpDrawerOpen(false)} />
      )}
      <OnboardingHints modifierLabel={modifierLabel()} onDismiss={() => {}} />
    </BrowserRouter>
  );
}
