import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import { BrowserRouter, Route, Routes } from "react-router";
import App from "./App.tsx";
import "./index.css";
import { GlobalLoader, Pending } from "./Loader.tsx";
import { SessionProvider } from "./session.tsx";
import { Shell } from "./ui.tsx";

// Pages load as separate chunks; the neon loader covers the wait.
const AdminEvent = lazy(() =>
  import("./pages/Admin.tsx").then((m) => ({ default: m.AdminEvent })),
);
const AdminEvents = lazy(() =>
  import("./pages/Admin.tsx").then((m) => ({ default: m.AdminEvents })),
);
const AdminPlayers = lazy(() =>
  import("./pages/Admin.tsx").then((m) => ({ default: m.AdminPlayers })),
);
const ScoreList = lazy(() => import("./pages/Score.tsx").then((m) => ({ default: m.ScoreList })));
const ScoreEvent = lazy(() => import("./pages/Score.tsx").then((m) => ({ default: m.ScoreEvent })));
const EventPage = lazy(() => import("./pages/Event.tsx"));
const EventsPage = lazy(() =>
  import("./pages/Lists.tsx").then((m) => ({ default: m.EventsPage })),
);
const LeaderboardPage = lazy(() =>
  import("./pages/Lists.tsx").then((m) => ({ default: m.LeaderboardPage })),
);
const LivePage = lazy(() => import("./pages/Live.tsx"));
const Login = lazy(() => import("./pages/Login.tsx"));
const Onboarding = lazy(() => import("./pages/Onboarding.tsx"));
const MyProfile = lazy(() =>
  import("./pages/Profile.tsx").then((m) => ({ default: m.MyProfile })),
);
const PublicProfile = lazy(() =>
  import("./pages/Profile.tsx").then((m) => ({ default: m.PublicProfile })),
);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <GlobalLoader />
        <Suspense fallback={<Pending />}>
          <Routes>
            <Route path="/" element={<App />} />
            <Route path="/login" element={<Login />} />
            <Route path="/welcome" element={<Onboarding />} />
            <Route path="/me" element={<MyProfile />} />
            <Route path="/p/:id" element={<PublicProfile />} />
            <Route path="/events" element={<EventsPage />} />
            <Route path="/events/:slug" element={<EventPage />} />
            <Route path="/t/:slug" element={<LivePage />} />
            <Route path="/leaderboard" element={<LeaderboardPage />} />
            <Route path="/score" element={<ScoreList />} />
            <Route path="/score/:slug" element={<ScoreEvent />} />
            <Route path="/admin" element={<AdminEvents />} />
            <Route path="/admin/players" element={<AdminPlayers />} />
            <Route path="/admin/events/:id" element={<AdminEvent />} />
            <Route
              path="*"
              element={
                <Shell>
                  <p className="text-ink-muted">Page not found.</p>
                </Shell>
              }
            />
          </Routes>
        </Suspense>
        <Analytics />
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
