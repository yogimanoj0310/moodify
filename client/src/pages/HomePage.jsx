import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, AudioLines, Clapperboard, LoaderCircle, Sparkles } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, runAgent } from "../api/http.js";
import { useAuth } from "../auth/AuthContext.jsx";
import ApprovalDialog from "../components/ApprovalDialog.jsx";
import AgentTrace from "../components/AgentTrace.jsx";
import MovieCard from "../components/MovieCard.jsx";
import SongCard from "../components/SongCard.jsx";

const examples = [
  "Friday night, tired — feel-good Telugu movie & songs",
  "Rainy day, chai, and a soft romantic movie",
  "నాకు ఈరోజు కొంచెం నవ్వించే సినిమా కావాలి",
  "Exam ayipoyindi, full mass vibe kavali!"
];

function initialTrace() {
  return { runId: null, plan: [], tools: [], observations: [] };
}

export default function HomePage({ onLogin }) {
  const [prompt, setPrompt] = useState("");
  const [trace, setTrace] = useState(initialTrace);
  const [runStatus, setRunStatus] = useState("idle");
  const [result, setResult] = useState(null);
  const [approval, setApproval] = useState(null);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [error, setError] = useState("");
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const controllerRef = useRef(null);

  useEffect(() => {
    if (location.state?.prompt) {
      setPrompt(location.state.prompt);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  async function submitPrompt(event) {
    event.preventDefault();
    const cleanPrompt = prompt.trim();
    if (!cleanPrompt || runStatus === "running") return;
    setError("");
    setResult(null);
    setApproval(null);
    setTrace(initialTrace());
    setRunStatus("running");
    const controller = new AbortController();
    controllerRef.current = controller;

    try {
      await runAgent(cleanPrompt, (eventName, data) => {
        if (eventName === "run.started") {
          setTrace((current) => ({ ...current, runId: data.runId }));
        } else if (eventName === "plan") {
          setTrace((current) => ({ ...current, plan: data.plan }));
        } else if (eventName === "tool.started") {
          setTrace((current) => ({
            ...current,
            tools: [...current.tools, {
              logId: data.logId,
              toolName: data.toolName,
              input: data.input,
              status: "running"
            }]
          }));
        } else if (eventName === "tool.completed") {
          setTrace((current) => ({
            ...current,
            tools: current.tools.map((tool) =>
              tool.logId === data.logId
                ? {
                    ...tool,
                    output: data.output,
                    outputSummary: data.outputSummary,
                    durationMs: data.durationMs,
                    status: data.status
                  }
                : tool
            )
          }));
        } else if (eventName === "observation") {
          setTrace((current) => ({
            ...current,
            observations: [...current.observations, data]
          }));
        } else if (eventName === "agent.awaiting_approval") {
          setApproval(data.approval);
          setRunStatus("awaiting_approval");
        } else if (eventName === "agent.completed" || eventName === "agent.clarification") {
          setResult(data.result);
          setRunStatus("completed");
        } else if (eventName === "run.failed") {
          setError(data.error || "The agent run failed.");
          setRunStatus("failed");
        }
      }, controller.signal);
    } catch (requestError) {
      if (requestError.name !== "AbortError") {
        setError(requestError.message || "The agent could not complete this request.");
        setRunStatus("failed");
        if (/sign in|guest prompt limit/i.test(requestError.message)) onLogin();
      }
    } finally {
      controllerRef.current = null;
    }
  }

  async function resolveApproval(approved) {
    if (!trace.runId) return;
    setApprovalBusy(true);
    setError("");
    try {
      const { data } = await api.post(`/agent/approve/${trace.runId}`, { approved });
      if (data.status === "awaiting_approval") {
        setApproval(data.approval);
        setRunStatus("awaiting_approval");
        return;
      }
      setApproval(null);
      setResult(data.result);
      setRunStatus("completed");
      setTrace((current) => {
        const publishTool = current.tools.find((tool) => tool.toolName === "publish_mood_card");
        const observation = {
          logId: publishTool?.logId,
          toolName: "publish_mood_card",
          outputSummary: approved
            ? `Mood Card published: ${data.result.moodCard?.url || "link ready"}`
            : "Publication rejected. No public card was created.",
          status: approved ? "done" : "failed"
        };
        const hasObservation = current.observations.some((item) => item.logId === observation.logId);
        return {
          ...current,
          tools: current.tools.map((tool) =>
          tool.toolName === "publish_mood_card" && tool.status === "awaiting_approval"
            ? {
                ...tool,
                status: approved ? "done" : "failed",
                outputSummary: approved
                  ? `Mood Card published: ${data.result.moodCard?.url || "link ready"}`
                  : "Publication rejected. No public card was created."
              }
            : tool
          ),
          observations: hasObservation
            ? current.observations.map((item) =>
                item.logId === observation.logId ? observation : item
              )
            : [...current.observations, observation]
        };
      });
    } catch (requestError) {
      setError(requestError.response?.data?.error || requestError.message || "Could not resolve approval.");
    } finally {
      setApprovalBusy(false);
    }
  }

  function startExample(value) {
    setPrompt(value);
    document.getElementById("mood-prompt")?.focus();
  }

  return (
    <main className="page-shell home-page">
      <section className="hero-section">
        <div className="hero-orb hero-orb-one" />
        <div className="hero-orb hero-orb-two" />
        <div className="hero-content">
          <div className="hero-badge"><span className="badge-spark"><Sparkles size={13} /></span> YOUR MOOD, DIRECTED</div>
          <h1>Some nights need<br /><span>a little movie magic.</span></h1>
          <p className="hero-subtitle">
            Tell us what the day felt like. Your AI curator will find the film and soundtrack to meet you there.
          </p>

          <div className="prompt-composer">
            <form onSubmit={submitPrompt}>
              <label className="sr-only" htmlFor="mood-prompt">Describe your mood or situation</label>
              <textarea
                id="mood-prompt"
                maxLength={1000}
                onChange={(event) => setPrompt(event.target.value)}
                placeholder="What kind of night are you in the mood for?"
                rows={3}
                value={prompt}
              />
              <div className="composer-footer">
                <span className="composer-hint"><AudioLines size={14} /> English, తెలుగు, Tanglish</span>
                <span className="char-count">{prompt.length}/1000</span>
              </div>
              <button className="primary-button compose-button" disabled={!prompt.trim() || runStatus === "running"} type="submit">
                {runStatus === "running" ? <><LoaderCircle className="spin" size={17} /> Curating…</> : <><Sparkles size={16} /> Find my MoodReel <ArrowRight size={17} /></>}
              </button>
            </form>
          </div>

          <div className="example-prompts">
            <span className="examples-label">TRY A VIBE</span>
            <div className="example-chips">
              {examples.map((example) => (
                <button key={example} className="example-chip" onClick={() => startExample(example)} type="button">
                  {example}
                </button>
              ))}
            </div>
          </div>
          <p className="guest-note">{user ? "Your discoveries are saved to your history." : "3 free mood prompts · Sign in to save your history and share cards"}</p>
        </div>
        <div className="hero-footnote"><Clapperboard size={14} /> A better kind of watchlist</div>
      </section>

      {error && <div className="page-alert" role="alert">{error}</div>}

      <section className="workspace-section" id="results">
        <AgentTrace trace={trace} runStatus={runStatus} />
        {result?.status === "needs_clarification" && (
          <div className="clarification-card result-enter">
            <span className="section-kicker">ONE QUICK QUESTION</span>
            <p>{result.question}</p>
          </div>
        )}
        {result?.status === "completed" && (
          <div className="results-block">
            <div className="results-heading">
              <div>
                <span className="section-kicker">YOUR MOODREEL IS READY</span>
                <h2>Tonight, taken care of.</h2>
                <p>{result.summary}</p>
              </div>
              {result.moodCard && (
                <button className="share-card-link" onClick={() => navigate(`/card/${result.moodCard.id}`)} type="button">
                  <Clapperboard size={16} /> View your Mood Card
                </button>
              )}
            </div>

            <div className="results-section">
              <div className="results-section-heading"><span className="result-number">01</span><div><h3>On the big screen</h3><p>Stories in the same frequency.</p></div></div>
              <div className="movie-grid">
                {result.movies.map((movie, index) => <MovieCard index={index} key={movie.id} movie={movie} />)}
              </div>
            </div>

            <div className="results-section song-results">
              <div className="results-section-heading"><span className="result-number">02</span><div><h3>Set the soundtrack</h3><p>Little previews, big feelings.</p></div></div>
              <div className="song-list">
                {result.songs.map((song, index) => <SongCard index={index} key={song.id} song={song} />)}
              </div>
            </div>
            <button className="new-prompt-button" onClick={() => { setResult(null); setTrace(initialTrace()); setRunStatus("idle"); document.getElementById("mood-prompt")?.focus(); }} type="button">
              Try another mood <ArrowDown size={15} />
            </button>
          </div>
        )}
      </section>
      <footer className="site-footer">
        <span>Made for the feeling between the credits.</span>
        <span>MOODREEL · AI-ASSISTED, HUMAN-APPROVED</span>
      </footer>

      <ApprovalDialog approval={approval} busy={approvalBusy} onResolve={resolveApproval} />
    </main>
  );
}
