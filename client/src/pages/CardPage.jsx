import { useEffect, useState } from "react";
import { ArrowLeft, Check, Copy, ExternalLink, Heart, Share2 } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api/http.js";
import MovieCard from "../components/MovieCard.jsx";
import SongCard from "../components/SongCard.jsx";

function updateMeta(selector, content) {
  const element = document.querySelector(selector);
  if (element) element.setAttribute("content", content);
}

export default function CardPage() {
  const { id } = useParams();
  const [card, setCard] = useState(null);
  const [error, setError] = useState("");
  const [shareError, setShareError] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    api.get(`/card/${id}`)
      .then(({ data }) => {
        if (active) setCard(data);
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.error || "This Mood Card could not be found.");
      });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (!card) return;
    const description = `A movie and music mood card: ${card.title}`;
    const image = card.content.movies.find((movie) => movie.posterUrl)?.posterUrl;
    document.title = `${card.title} — MoodReel`;
    updateMeta('meta[name="description"]', description);
    updateMeta('meta[property="og:title"]', `${card.title} — MoodReel`);
    updateMeta('meta[property="og:description"]', description);
    updateMeta('meta[property="og:url"]', window.location.href);
    if (image) updateMeta('meta[property="og:image"]', image);
    updateMeta('meta[name="twitter:title"]', `${card.title} — MoodReel`);
    updateMeta('meta[name="twitter:description"]', description);
    if (image) updateMeta('meta[name="twitter:image"]', image);
    return () => {
      document.title = "MoodReel — your mood, made into a movie night";
      updateMeta('meta[property="og:title"]', "MoodReel — your mood, made into a movie night");
      updateMeta('meta[property="og:description"]', "AI-curated movies and music for the feeling you're in.");
      updateMeta('meta[property="og:url"]', window.location.origin);
      updateMeta('meta[property="og:image"]', "");
      updateMeta('meta[name="twitter:title"]', "MoodReel — your mood, made into a movie night");
      updateMeta('meta[name="twitter:description"]', "AI-curated movies and music for the feeling you're in.");
      updateMeta('meta[name="twitter:image"]', "");
    };
  }, [card]);

  async function shareCard() {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: card.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch (shareError) {
      if (shareError.name !== "AbortError") setShareError("Could not share this link.");
    }
  }

  if (error) {
    return (
      <main className="page-shell card-error">
        <div className="empty-icon"><Heart size={23} /></div>
        <span className="section-kicker">THE FEELING FADED</span>
        <h1>Card not found.</h1>
        <p>{error}</p>
        <Link className="text-link" to="/"><ArrowLeft size={15} /> Back to MoodReel</Link>
      </main>
    );
  }
  if (!card) return <main className="page-shell loading-state"><span className="loading-ring" /> Opening this Mood Card…</main>;

  return (
    <main className="page-shell public-card-page">
      <div className="public-card-topbar">
        <Link aria-label="Back to MoodReel" className="brand" to="/">
          <span className="brand-mark"><Heart size={17} /></span>
          <span>mood<span className="brand-accent">reel</span></span>
        </Link>
        <button className="share-card-button" onClick={shareCard} type="button">
          {copied ? <Check size={16} /> : navigator.share ? <Share2 size={16} /> : <Copy size={16} />}
          {copied ? "Copied" : "Share this card"}
        </button>
      </div>
      {shareError && <div className="page-alert" role="alert">{shareError}</div>}

      <header className="public-card-hero">
        <span className="section-kicker"><span className="live-dot" /> A MOODREEL MOOD CARD</span>
        <h1>{card.title}</h1>
        <p>A little collection of stories and sounds, picked for a feeling.</p>
        <time>{new Intl.DateTimeFormat(undefined, { dateStyle: "long" }).format(new Date(card.createdAt))}</time>
      </header>

      <section className="results-section public-card-section">
        <div className="results-section-heading"><span className="result-number">01</span><div><h3>On the big screen</h3><p>Stories in this mood.</p></div></div>
        <div className="movie-grid">
          {card.content.movies.map((movie, index) => (
            <MovieCard index={index} key={movie.id} movie={{ ...movie, whyItFits: movie.overview || "Picked for this MoodReel." }} />
          ))}
        </div>
      </section>

      <section className="results-section public-card-section">
        <div className="results-section-heading"><span className="result-number">02</span><div><h3>Set the soundtrack</h3><p>Press play and stay a while.</p></div></div>
        <div className="song-list">
          {card.content.songs.map((song, index) => (
            <SongCard index={index} key={song.id} song={{ ...song, whyItFits: "" }} />
          ))}
        </div>
      </section>

      <footer className="public-card-footer">
        <span>Picked with a little help from AI, shared with your approval.</span>
        <Link className="text-link" to="/">Make your own MoodReel <ExternalLink size={14} /></Link>
      </footer>
    </main>
  );
}
