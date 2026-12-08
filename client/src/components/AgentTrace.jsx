import { AlertCircle, Check, Clock3, Eye, LoaderCircle, Sparkles, Terminal } from "lucide-react";

function StatusMark({ status }) {
  if (status === "done") return <span className="trace-status done"><Check size={13} /></span>;
  if (status === "failed") return <span className="trace-status failed"><AlertCircle size={13} /></span>;
  if (status === "awaiting_approval") return <span className="trace-status awaiting"><Clock3 size={13} /></span>;
  return <span className="trace-status running"><LoaderCircle className="spin" size={13} /></span>;
}

export default function AgentTrace({ trace, runStatus }) {
  if (!trace?.runId && !trace?.plan?.length && !trace?.tools?.length) return null;

  return (
    <section aria-live="polite" className="trace-panel">
      <div className="section-kicker"><span className="live-dot" /> AGENT TRACE</div>
      <div className="trace-head">
        <div>
          <h2>Thinking it through<span className="typing-dots"><i /><i /><i /></span></h2>
          <p>Every step, out in the open.</p>
        </div>
        <span className={`run-state-pill ${runStatus}`}>{runStatus === "completed" ? "COMPLETE" : runStatus === "failed" ? "FAILED" : runStatus === "awaiting_approval" ? "AWAITING YOU" : "IN PROGRESS"}</span>
      </div>

      <div className="trace-step plan-step">
        <StatusMark status={trace.plan.length ? "done" : "running"} />
        <div className="trace-content">
          <div className="trace-row-title"><Sparkles size={15} /><strong>Plan</strong></div>
          {trace.plan.length ? (
            <ol className="plan-list">{trace.plan.map((step, index) => <li key={`${index}-${step}`}>{step}</li>)}</ol>
          ) : <p className="trace-pending">Building a short plan…</p>}
        </div>
      </div>

      {trace.tools.map((tool, index) => (
        <div className={`trace-step tool-step ${tool.status}`} key={tool.logId || `${tool.toolName}-${index}`}>
          <StatusMark status={tool.status} />
          <div className="trace-content">
            <div className="trace-row-title">
              <Terminal size={14} />
              <strong>{tool.toolName}</strong>
              {Number.isFinite(tool.durationMs) && <span className="duration">{tool.durationMs} ms</span>}
            </div>
            <details className="tool-input">
              <summary>Inputs</summary>
              <pre>{JSON.stringify(tool.input, null, 2)}</pre>
            </details>
            {tool.outputSummary && <p className={`tool-output ${tool.status === "failed" ? "error-copy" : ""}`}>{tool.outputSummary}</p>}
            {trace.observations?.find((observation) => observation.logId === tool.logId) && (
              <div className="observation-block">
                <span><Eye size={12} /> Observation</span>
                <p>{trace.observations.find((observation) => observation.logId === tool.logId).outputSummary}</p>
              </div>
            )}
          </div>
        </div>
      ))}

      {runStatus === "completed" && (
        <div className="trace-step finish-step">
          <StatusMark status="done" />
          <div className="trace-content"><div className="trace-row-title"><Check size={15} /><strong>Final answer</strong></div></div>
        </div>
      )}
    </section>
  );
}
