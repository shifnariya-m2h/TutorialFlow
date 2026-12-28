import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useParams } from "react-router-dom";
import { Layout } from "./components/Layout";
import { ToastProvider } from "./components/Toast";
import { DashboardPage } from "./pages/DashboardPage";
import { HowItWorksPage } from "./pages/HowItWorksPage";
import { LandingPage } from "./pages/LandingPage";
import { SettingsPage } from "./pages/SettingsPage";

// The workflow pages carry the editors and the cursor player; load them only when opened.
const RecordingPage = lazy(() => import("./pages/RecordingPage").then((m) => ({ default: m.RecordingPage })));
const TutorialPage = lazy(() => import("./pages/TutorialPage").then((m) => ({ default: m.TutorialPage })));

/** Old per-stage links now all open the single tutorial page. */
function ToTutorial() {
  const { id = "" } = useParams();
  return <Navigate to={`/tutorial/${id}`} replace />;
}

export default function App() {
  return (
    <ToastProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<LandingPage />} />
          <Route path="/tutorials" element={<DashboardPage />} />
          <Route path="/history" element={<Navigate to="/tutorials" replace />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/record/:id" element={<Suspense fallback={null}><RecordingPage /></Suspense>} />
          <Route path="/tutorial/:id" element={<Suspense fallback={null}><TutorialPage /></Suspense>} />
          {["preview", "analyse", "script", "voice", "final"].map((old) => (
            <Route key={old} path={`/${old}/:id`} element={<ToTutorial />} />
          ))}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </ToastProvider>
  );
}
