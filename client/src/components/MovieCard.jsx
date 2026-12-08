import { ExternalLink, Star } from "lucide-react";

export default function MovieCard({ movie, index = 0 }) {
  return (
    <article className="movie-card result-enter" style={{ "--stagger": `${index * 75}ms` }}>
      <div className="movie-poster-wrap">
        {movie.posterUrl ? (
          <img alt={`${movie.title} poster`} className="movie-poster" loading="lazy" src={movie.posterUrl} />
        ) : (
          <div className="poster-fallback"><span>MR</span></div>
        )}
        <span className="movie-rating"><Star size={13} fill="currentColor" /> {Number(movie.rating).toFixed(1)}</span>
      </div>
      <div className="movie-info">
        <div className="movie-heading">
          <h3>{movie.title}</h3>
          {movie.releaseDate && <span className="release-year">{movie.releaseDate.slice(0, 4)}</span>}
        </div>
        <p className="fit-reason">{movie.whyItFits}</p>
        {movie.trailerUrl ? (
          <a className="text-link" href={movie.trailerUrl} rel="noreferrer" target="_blank">
            Watch trailer <ExternalLink size={13} />
          </a>
        ) : (
          <span className="subtle-note">Trailer unavailable</span>
        )}
      </div>
    </article>
  );
}
