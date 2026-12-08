function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function isHttpsUrl(value) {
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function sendError(response, status, message) {
  response.statusCode = status;
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  return response.end(message);
}

export default async function handler(request, response) {
  const apiUrl = process.env.MOODREEL_API_URL;
  const cardId = request.query.id;
  if (!apiUrl || typeof cardId !== "string") {
    return sendError(response, 503, "Mood Card previews are not configured.");
  }

  let cardResponse;
  try {
    const baseUrl = apiUrl.replace(/\/+$/, "");
    cardResponse = await fetch(
      `${baseUrl}/api/card/${encodeURIComponent(cardId)}`,
      { signal: AbortSignal.timeout(8000) }
    );
  } catch {
    return sendError(response, 502, "Mood Card preview is temporarily unavailable.");
  }

  if (!cardResponse.ok) {
    return sendError(response, cardResponse.status === 404 ? 404 : 502, "Mood Card preview is unavailable.");
  }

  let card;
  try {
    card = await cardResponse.json();
  } catch {
    return sendError(response, 502, "Mood Card preview is invalid.");
  }

  const title = `${card.title} — MoodReel`;
  const description = `A movie and music mood card: ${card.title}`;
  const host = request.headers["x-forwarded-host"] || request.headers.host || process.env.VERCEL_URL;
  if (!host) return sendError(response, 503, "Mood Card preview host is not configured.");
  const cardUrl = new URL(`/card/${encodeURIComponent(card.id)}`, `https://${host}`).toString();
  const posterUrl = card.content?.movies?.find((movie) =>
    typeof movie.posterUrl === "string" && isHttpsUrl(movie.posterUrl)
  )?.posterUrl;
  const imageTag = posterUrl
    ? `<meta property="og:image" content="${escapeHtml(posterUrl)}"><meta name="twitter:image" content="${escapeHtml(posterUrl)}">`
    : "";
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><meta name="description" content="${escapeHtml(description)}"><meta property="og:type" content="website"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(description)}"><meta property="og:url" content="${escapeHtml(cardUrl)}">${imageTag}<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(description)}"><meta http-equiv="refresh" content="0;url=${escapeHtml(cardUrl)}"></head><body><a href="${escapeHtml(cardUrl)}">${escapeHtml(title)}</a></body></html>`;

  response.statusCode = 200;
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.setHeader("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
  return response.end(html);
}
