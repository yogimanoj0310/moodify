import { Link } from "react-router-dom";

export default function NotFoundPage() {
  return (
    <main className="page-shell card-error">
      <span className="section-kicker">SCENE NOT FOUND</span>
      <h1>That page missed its cue.</h1>
      <p>Let’s find a better story.</p>
      <Link className="text-link" to="/">Back to MoodReel</Link>
    </main>
  );
}
