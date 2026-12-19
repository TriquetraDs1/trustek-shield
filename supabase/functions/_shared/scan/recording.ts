import type { FetchLike } from "./types.ts";

/** One recorded HTTP exchange. Bodies are capped so fixtures stay small. */
export interface RecordedResponse {
  url: string;
  method: string;
  status: number;
  headers: Record<string, string>;
  body: string;
  /** Set when the request failed instead of returning a response. */
  error?: string;
}

export interface Fixture {
  /** What was scanned. */
  input: string;
  /** "phishing" or "benign", from the source the case came from. */
  label: "phishing" | "benign";
  source: string;
  recordedAt: string;
  /** Verdict when recorded, for reference. Tests check the label, not this. */
  verdictAtRecording?: string;
  responses: RecordedResponse[];
}

const MAX_BODY = 300_000;

/** Remove API keys from recorded URLs, so fixtures can be committed safely. */
export const scrubUrl = (url: string) => url.replace(/([?&]key=)[^&]+/g, "$1REDACTED");
const keyOf = (method: string, url: string) => `${method.toUpperCase()} ${scrubUrl(url)}`;

/** Wrap fetch so every exchange is kept, to save a case that can be replayed forever. */
export function recordingFetch(inner: FetchLike): { fetch: FetchLike; responses: RecordedResponse[] } {
  const responses: RecordedResponse[] = [];
  const fetchFn: FetchLike = async (url, init) => {
    const method = init?.method ?? "GET";
    try {
      const response = await inner(url, init);
      const body = (await response.clone().text().catch(() => "")).slice(0, MAX_BODY);
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => (headers[key] = value));
      responses.push({ url: scrubUrl(url), method, status: response.status, headers, body });
      return response;
    } catch (error) {
      responses.push({ url: scrubUrl(url), method, status: 0, headers: {}, body: "", error: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  };
  return { fetch: fetchFn, responses };
}

/** A fetch that answers only from a recording. Unknown requests fail like a network error. */
export function replayFetch(responses: RecordedResponse[]): FetchLike {
  const byKey = new Map(responses.map((r) => [keyOf(r.method, r.url), r]));
  return async (url, init) => {
    const recorded = byKey.get(keyOf(init?.method ?? "GET", url));
    if (!recorded || recorded.error) throw new TypeError(recorded?.error ?? `fetch failed: not in recording: ${url}`);
    const noBody = recorded.status === 204 || recorded.status === 304 || (recorded.status >= 300 && recorded.status < 400);
    return new Response(noBody ? null : recorded.body, { status: recorded.status, headers: recorded.headers });
  };
}
