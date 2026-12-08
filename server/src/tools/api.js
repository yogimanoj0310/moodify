export class ToolApiError extends Error {
  constructor(message, { code = "UPSTREAM_ERROR", status = null } = {}) {
    super(message);
    this.name = "ToolApiError";
    this.code = code;
    this.status = status;
  }
}

function retryDelay(response, retryIndex, baseDelayMs) {
  const retryAfter = response?.headers?.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) {
      return Math.min(Math.max(seconds * 1000, 0), 2000);
    }
    const retryAt = Date.parse(retryAfter);
    if (Number.isFinite(retryAt)) {
      return Math.min(Math.max(retryAt - Date.now(), 0), 2000);
    }
  }
  return Math.min(baseDelayMs * 2 ** retryIndex, 2000);
}

function wait(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function fetchJsonWithRetry(
  url,
  {
    fetchImpl = globalThis.fetch,
    timeoutMs = 10000,
    maxRetries = 2,
    baseDelayMs = 250
  } = {}
) {
  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response;

    try {
      response = await fetchImpl(url, {
        signal: controller.signal,
        headers: { accept: "application/json" }
      });

      if (response.ok) {
        try {
          return await response.json();
        } catch {
          throw new ToolApiError("The upstream service returned invalid JSON", {
            code: "INVALID_UPSTREAM_RESPONSE",
            status: response.status
          });
        }
      }

      const retryable = response.status === 429 || response.status >= 500;
      lastError = new ToolApiError(
        retryable
          ? "The upstream service is temporarily unavailable"
          : "The upstream service rejected the request",
        { code: retryable ? "UPSTREAM_UNAVAILABLE" : "UPSTREAM_REJECTED", status: response.status }
      );
      if (!retryable) throw lastError;
    } catch (error) {
      if (error instanceof ToolApiError && error.code === "UPSTREAM_REJECTED") {
        throw error;
      }
      if (error instanceof ToolApiError && error.code === "INVALID_UPSTREAM_RESPONSE") {
        throw error;
      }
      lastError =
        error instanceof ToolApiError
          ? error
          : new ToolApiError("The upstream request timed out or failed", {
              code: controller.signal.aborted ? "UPSTREAM_TIMEOUT" : "UPSTREAM_UNAVAILABLE"
            });
    } finally {
      clearTimeout(timeout);
    }

    if (attempt < maxRetries) {
      await wait(retryDelay(response, attempt, baseDelayMs));
    }
  }

  throw lastError ?? new ToolApiError("The upstream request failed");
}
