import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import App from "./App.tsx";
import "./index.css";
import { AdminEvent, AdminEvents, AdminPlayers } from "./pages/Admin.tsx";
import EventPage from "./pages/Event.tsx";
import { EventsPage, LeaderboardPage } from "./pages/Lists.tsx";
import Login from "./pages/Login.tsx";
import Onboarding from "./pages/Onboarding.tsx";
import { MyProfile, PublicProfile } from "./pages/Profile.tsx";
import { SessionProvider } from "./session.tsx";
import { Shell } from "./ui.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <Routes>
          <Route path="/" element={<App />} />
          <Route path="/login" element={<Login />} />
          <Route path="/welcome" element={<Onboarding />} />
          <Route path="/me" element={<MyProfile />} />
          <Route path="/p/:id" element={<PublicProfile />} />
          <Route path="/events" element={<EventsPage />} />
          <Route path="/events/:slug" element={<EventPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/admin" element={<AdminEvents />} />
          <Route path="/admin/players" element={<AdminPlayers />} />
          <Route path="/admin/events/:id" element={<AdminEvent />} />
          <Route path="*" element={<Shell><p className="text-ink-muted">Page not found.</p></Shell>} />
        </Routes>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
