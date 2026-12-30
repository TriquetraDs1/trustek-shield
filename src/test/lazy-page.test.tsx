import { Suspense } from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LoadGuard } from "@/components/LoadGuard";
import { lazyPage, reloadForUpdate } from "@/lib/lazy-page";

const gone = () => Promise.reject(new TypeError("Failed to fetch dynamically imported module"));

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 200 })));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("a page whose file is gone after an update", () => {
  it("reloads once, then stops", async () => {
    const reload = vi.fn();
    expect(await reloadForUpdate(reload)).toBe(true);
    expect(await reloadForUpdate(reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("doesn't reload without a connection", async () => {
    vi.stubGlobal("fetch", vi.fn(gone));
    const reload = vi.fn();
    expect(await reloadForUpdate(reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("doesn't reload when the browser can't note it, or it could loop", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const reload = vi.fn();
    expect(await reloadForUpdate(reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it("says so when the reload didn't help, and that the text is kept", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    sessionStorage.setItem("trustek_reloaded", String(Date.now()));
    const reload = vi.fn();
    const Page = lazyPage(gone, reload);
    render(
      <MemoryRouter initialEntries={[{ pathname: "/simple", state: { text: "my message" } }]}>
        <LoadGuard>
          <Suspense fallback={null}>
            <Page />
          </Suspense>
        </LoadGuard>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("heading", { name: "This page didn't load" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("What you pasted is still here.");
    expect(reload).not.toHaveBeenCalled();
  });
});
