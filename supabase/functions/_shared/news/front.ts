import type { FetchLike } from "../scan/types.ts";

/**
 * Asks the worker for the full News check and, when the server stopped it for using too much processor time,
 * once more for the lighter one. Runs in check-news, so everyone who uses the API gets an answer, not only the website.
 */
export async function askWorker(ask: (quick: boolean) => ReturnType<FetchLike>, quick: boolean, wait = (ms: number) => new Promise((done) => setTimeout(done, ms))): Promise<{ status: number; body: unknown }> {
  for (const light of quick ? [true, true] : [false, true, true]) {
    try {
      const response = await ask(light);
      const body = (await response.json().catch(() => null)) as unknown;
      // Below 500 is a real answer, also when it says the link is wrong.
      if (response.status < 500 && body) return { status: response.status, body };
      console.error(`news worker: HTTP ${response.status}${light ? " (lighter check)" : ""}`);
    } catch (error) {
      console.error("news worker:", error instanceof Error ? error.message : error);
    }
    // Others may be using the same allowance, so don't all come back at once.
    await wait(700 + Math.random() * 1300);
  }
  return { status: 503, body: { error: "The checking service is busy. Try again in a minute." } };
}
