import * as React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { Shell } from "./components/Shell";
import { Projects, NewProject } from "./routes/Projects";
import { Plan } from "./routes/Plan";
import { Explore } from "./routes/Explore";
import { Design } from "./routes/Design";
import { Review } from "./routes/Review";
import { Deliver } from "./routes/Deliver";
import { SettingsConnections, SettingsPreferences } from "./routes/Review";

const DEFAULT_PROJECT = { name: "Forma", branch: "main" };

export default function App() {
  const [theme, setTheme] = React.useState<"light" | "dark">("light");

  React.useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.body.classList.toggle("dark", theme === "dark");
  }, [theme]);

  return (
    <BrowserRouter>
      <Shell
        project={DEFAULT_PROJECT}
        theme={theme}
        onThemeToggle={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
      >
        <Routes>
          <Route path="/" element={<Navigate to="/projects" replace />} />
          <Route path="/projects" element={<Projects />} />
          <Route path="/projects/new" element={<NewProject />} />
          <Route path="/p/:projectId" element={<Navigate to="plan" replace />} />
          <Route path="/p/:projectId/plan" element={<Plan />} />
          <Route path="/p/:projectId/explore" element={<Explore />} />
          <Route path="/p/:projectId/design/:pageId" element={<Design />} />
          <Route path="/p/:projectId/review" element={<Review />} />
          <Route path="/p/:projectId/deliver" element={<Deliver />} />
          <Route path="/settings/connections" element={<SettingsConnections />} />
          <Route path="/settings/preferences" element={<SettingsPreferences />} />
          <Route path="*" element={<Navigate to="/projects" replace />} />
        </Routes>
      </Shell>
    </BrowserRouter>
  );
}
