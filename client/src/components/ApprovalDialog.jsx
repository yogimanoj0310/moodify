import { Check, Globe2, X } from "lucide-react";

export default function ApprovalDialog({ approval, busy, onResolve }) {
  if (!approval) return null;

  return (
    <div className="modal-backdrop approval-backdrop">
      <section aria-labelledby="approval-title" aria-modal="true" className="approval-dialog modal-panel" role="dialog">
        <div className="approval-icon"><Globe2 size={23} /></div>
        <p className="eyebrow">YOUR CHOICE, ALWAYS</p>
        <h2 id="approval-title">Make this mood public?</h2>
        <p className="muted-copy">
          The agent wants to publish <strong>{approval.title}</strong> as a shareable Mood Card.
          Nothing is published unless you approve.
        </p>
        <div className="approval-preview">
          <div><span>FEATURED MOVIES</span><p>{approval.movieTitles?.join(" · ") || "Your selected recommendations"}</p></div>
          <div><span>MATCHING SONGS</span><p>{approval.songTitles?.join(" · ") || "Your selected soundtrack"}</p></div>
        </div>
        <div className="approval-actions">
          <button className="secondary-button" disabled={busy} onClick={() => onResolve(false)} type="button">
            <X size={16} /> Reject
          </button>
          <button className="primary-button" disabled={busy} onClick={() => onResolve(true)} type="button">
            <Check size={17} /> {busy ? "Saving…" : "Approve & publish"}
          </button>
        </div>
        <p className="privacy-note">Public means anyone with the link can view this card.</p>
      </section>
    </div>
  );
}
