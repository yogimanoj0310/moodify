import { useState } from "react";
import { Route, Routes, useLocation } from "react-router-dom";
import AuthDialog from "./components/AuthDialog.jsx";
import SiteHeader from "./components/SiteHeader.jsx";
import CardPage from "./pages/CardPage.jsx";
import HistoryPage from "./pages/HistoryPage.jsx";
import HomePage from "./pages/HomePage.jsx";
import NotFoundPage from "./pages/NotFoundPage.jsx";

export default function App() {
  const [authOpen, setAuthOpen] = useState(false);
  const location = useLocation();
  const isPublicCard = location.pathname.startsWith("/card/");

  return (
    <div className="app-shell">
      {!isPublicCard && <SiteHeader onLogin={() => setAuthOpen(true)} />}
      <Routes>
        <Route element={<HomePage onLogin={() => setAuthOpen(true)} />} path="/" />
        <Route element={<HistoryPage onLogin={() => setAuthOpen(true)} />} path="/history" />
        <Route element={<CardPage />} path="/card/:id" />
        <Route element={<NotFoundPage />} path="*" />
      </Routes>
      <AuthDialog onClose={() => setAuthOpen(false)} open={authOpen} />
    </div>
  );
}
