import { useEffect, useState } from "react";
import { ArrowUpRight, Clock3, RotateCw, Sparkles } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api/http.js";
import { useAuth } from "../auth/AuthContext.jsx";

function formatDate(value) {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(new Date(value));
}

export default function HistoryPage({ onLogin }) {
  const { user, loading } = useAuth();
  const [runs, setRuns] = useState([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    if (!user || loading) {
      setBusy(false);
      return () => { active = false; };
    }

    setBusy(true);
    setError("");
    api.get("/history")
      .then(({ data }) => {
        if (active) setRuns(data.runs);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.error || "Your history could not be loaded.");
      })
      .finally(() => {
        if (active) setBusy(false);
      });

    return () => { active = false; };
  }, [loading, user]);

  if (loading || busy) {
    return <main className="page-shell loading-state"><span className="loading-ring" /> Loading your history…</main>;
  }

  if (!user) {
    return (
      <main className="page-shell empty-history">
        <div className="empty-icon"><Clock3 size={24} /></div>
        <span className="section-kicker">YOUR STORY, SAVED</span>
        <h1>Sign in to see your history.</h1>
        <p>Guest sessions are for exploring. Your account keeps every MoodReel close by.</p>
        <button className="primary-button" onClick={onLogin} type="button">Sign in to continue</button>
      </main>
    );
  }

  return (
    <main className="page-shell history-page">
      <div className="history-title-row">
        <div>
          <span className="section-kicker">YOUR PRIVATE COLLECTION</span>
          <h1>Rewind the mood.</h1>
          <p>Every prompt, plan, and little discovery in one place.</p>
        </div>
        <Link className="history-discover-link" to="/"><Sparkles size={16} /> New MoodReel</Link>
      </div>

      {error && <div className="page-alert" role="alert">{error}</div>}
      {!error && runs.length === 0 && (
        <div className="empty-history-card">
          <span className="empty-icon"><Clock3 size={22} /></span>
          <h2>No reels, just yet.</h2>
          <p>Your next great movie night starts with a feeling.</p>
          <Link className="text-link" to="/">Find your first MoodReel <ArrowUpRight size={14} /></Link>
        </div>
      )}

      <div className="history-list">
        {runs.map((run) => (
          <article className="history-card" key={run.id}>
            <div className="history-card-top">
              <span className={`history-status ${run.status}`}>{run.status.replaceAll("_", " ")}</span>
              <time>{formatDate(run.createdAt)}</time>
            </div>
            <h2>{run.prompt}</h2>
            {run.result?.summary && <p className="history-summary">{run.result.summary}</p>}
            <div className="history-metadata">
              <span>{run.toolLogs.length} tool {run.toolLogs.length === 1 ? "call" : "calls"}</span>
              {run.result?.movies?.length > 0 && <span>{run.result.movies.length} movies</span>}
              {run.result?.songs?.length > 0 && <span>{run.result.songs.length} songs</span>}
              {run.result?.moodCard?.id && <Link to={`/card/${run.result.moodCard.id}`}>Open Mood Card <ArrowUpRight size={13} /></Link>}
            </div>
            <div className="history-card-bottom">
              <span className="history-tool-summary">
                {run.toolLogs.slice(0, 3).map((tool) => tool.toolName.replaceAll("_", " ")).join(" · ") || "No tools were needed"}
              </span>
              <button
                className="rerun-button"
                onClick={() => navigate("/", { state: { prompt: run.prompt } })}
                type="button"
              >
                <RotateCw size={14} /> Rerun
              </button>
            </div>
          </article>
        ))}
      </div>
    </main>
  );
}
