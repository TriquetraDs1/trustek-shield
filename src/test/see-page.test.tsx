import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SeePage } from "@/components/report/SeePage";
import { hindi } from "@/lib/report/hindi";
import type { ScanReport } from "@/lib/scan/client";
import { takePicture } from "../../supabase/functions/_shared/scan/checks/visual.ts";

const JPEG = "/9j/4AAQSkZJRg==";
const env = { SCREENSHOT_WORKER_URL: "https://shots.example.workers.dev", SCREENSHOT_WORKER_SECRET: "s" };
const answer = (body: unknown, status = 200) => vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
const report = { url: "https://pay.example.com/", hostname: "pay.example.com", canPicture: true, signals: [] } as unknown as ScanReport;

describe("taking the picture", () => {
  it("asks the worker for a phone picture and passes it on", async () => {
    const fetch = answer({ picture: JPEG, finalUrl: "https://end.example.com/", title: "Win" });
    expect(await takePicture(fetch, env, "https://pay.example.com/")).toEqual({ picture: JPEG, finalUrl: "https://end.example.com/", title: "Win" });
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ url: "https://pay.example.com/", picture: true });
  });

  it("says what went wrong in words that exist in Hindi", async () => {
    const wrong: Array<[unknown, number, RegExp]> = [
      [{ error: "limit" }, 429, /used up today's free pictures/],
      [{ error: "x" }, 422, /didn't open/],
      [{ error: "x" }, 502, /couldn't take a picture/],
      [{ picture: "PHN2Zz48c2NyaXB0Pg==" }, 200, /couldn't take a picture/], // not a JPEG
    ];
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    for (const [body, status, message] of wrong) {
      const error = await takePicture(answer(body, status), env, "https://a.com/").catch((e: Error) => e);
      expect((error as Error).message).toMatch(message);
      expect(hindi((error as Error).message)).toMatch(/[ऀ-ॿ]/);
    }
    await expect(takePicture(answer({}), {}, "https://a.com/")).rejects.toThrow(/aren't set up/);
  });
});

describe("the picture in a report", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("is taken only when someone asks, and names the site it shows", async () => {
    const fetch = answer({ picture: JPEG, finalUrl: "https://end.example.com/x", title: "" });
    vi.stubGlobal("fetch", fetch);
    render(<SeePage report={report} />);
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "See the page without opening it" }));
    expect((await screen.findByRole("img")).getAttribute("src")).toBe(`data:image/jpeg;base64,${JPEG}`);
    expect(screen.getByAltText("Picture of end.example.com")).toBeInTheDocument();
    expect(screen.getByText(/go by the address and not by the looks/)).toBeInTheDocument();
  });

  it("keeps the button when it fails, with the reason", async () => {
    vi.stubGlobal("fetch", answer({ error: "The site didn't open, so there is no picture of it." }, 400));
    render(<SeePage report={report} />);
    fireEvent.click(screen.getByRole("button"));
    expect(await screen.findByText(/there is no picture of it/)).toBeInTheDocument();
    expect(screen.getByRole("button")).toBeEnabled();
  });

  it("isn't offered when pictures are off or the site is gone", () => {
    const gone = { id: "dns-resolves", status: "warning", category: "domain", label: "Domain exists", summary: "" } as const;
    const { container } = render(<><SeePage /><SeePage report={{ ...report, canPicture: undefined }} /><SeePage report={{ ...report, signals: [gone] }} /></>);
    expect(container).toBeEmptyDOMElement();
  });
});
