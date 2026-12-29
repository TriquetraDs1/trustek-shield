import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "@/App";

const renderAt = (path: string) => {
  window.history.pushState({}, "", path);
  return render(<App />);
};

describe("routing", () => {
  it("opens the dashboard without an account", async () => {
    renderAt("/dashboard");
    expect(await screen.findByRole("heading", { name: "What do you want to check?" })).toBeInTheDocument();
  });

  it("sends old login links to the dashboard", async () => {
    renderAt("/auth");
    expect(await screen.findByRole("heading", { name: "What do you want to check?" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/dashboard");
  });

  it("never asks for a password", async () => {
    const { container } = renderAt("/");
    await userEvent.click(await screen.findByRole("link", { name: "Your recent checks" }));
    expect(window.location.pathname).toBe("/dashboard");
    expect(container.querySelector("input[type=password]")).toBeNull();
  });

  it("takes what you paste on the home page to the check without putting it in the address", async () => {
    renderAt("/");
    await userEvent.type(await screen.findByLabelText("Link, message, phone number or UPI ID"), "my private message");
    await userEvent.click(screen.getByRole("button", { name: "Check" }));
    // Wait for the new page, or this can find the home page's box just before it goes.
    await screen.findByRole("heading", { name: "Is this a scam?" });
    expect(await screen.findByDisplayValue("my private message")).toBeInTheDocument();
    expect(window.location.href).not.toContain("private");
  });

  it("opens a tool page from the dashboard", async () => {
    renderAt("/dashboard");
    await userEvent.click(await screen.findByRole("link", { name: /Website check/ }));
    expect(window.location.pathname).toBe("/tools/website-scanner");
    expect(screen.getByRole("heading", { name: "Website check" })).toBeInTheDocument();
  });

  it("shows the 404 page for an unknown tool", async () => {
    renderAt("/tools/does-not-exist");
    expect(await screen.findByText("We can't find that page")).toBeInTheDocument();
  });
});
