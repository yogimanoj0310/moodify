import { Music2 } from "lucide-react";

export default function SongCard({ song, index = 0 }) {
  return (
    <article className="song-card result-enter" style={{ "--stagger": `${index * 65}ms` }}>
      <div className="song-art">
        {song.coverUrl ? (
          <img alt={`${song.album} cover`} loading="lazy" src={song.coverUrl} />
        ) : (
          <span><Music2 size={20} /></span>
        )}
      </div>
      <div className="song-details">
        <strong title={song.title}>{song.title}</strong>
        <span title={`${song.artist} · ${song.album}`}>{song.artist} · {song.album}</span>
        {song.whyItFits && <p>{song.whyItFits}</p>}
      </div>
      {song.previewUrl ? (
        <audio aria-label={`30 second preview of ${song.title}`} controls preload="none" src={song.previewUrl}>
          Audio preview unavailable.
        </audio>
      ) : (
        <span className="no-preview">No preview</span>
      )}
    </article>
  );
}
