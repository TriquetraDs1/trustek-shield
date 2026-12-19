import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import App from "@/App";

const renderAt = (path: string) => {
  window.history.pushState({}, "", path);
  return render(<App />);
};

const logIn = () => {
  localStorage.setItem("trustek_user", JSON.stringify({ id: "1", email: "a@b.co", name: "Asha" }));
};

describe("routing", () => {
  it("sends logged-out visitors from the dashboard to the login page", async () => {
    renderAt("/dashboard");
    expect(await screen.findByRole("tab", { name: "Login" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/auth");
  });

  it("shows the dashboard to a logged-in user", async () => {
    logIn();
    renderAt("/dashboard");
    expect(await screen.findByText("Welcome, Asha")).toBeInTheDocument();
  });

  it("opens a tool page from the dashboard", async () => {
    logIn();
    renderAt("/dashboard");
    const buttons = await screen.findAllByRole("button", { name: "Launch Tool" });
    await userEvent.click(buttons[1]);
    expect(window.location.pathname).toBe("/tools/website-scanner");
    expect(screen.getByRole("heading", { name: "Website Scanner" })).toBeInTheDocument();
  });

  it("shows the 404 page for an unknown tool", async () => {
    logIn();
    renderAt("/tools/does-not-exist");
    expect(await screen.findByText("Oops! Page not found")).toBeInTheDocument();
  });

  it("does not crash when stored login data is corrupt", async () => {
    localStorage.setItem("trustek_user", "{not json");
    renderAt("/dashboard");
    expect(await screen.findByRole("tab", { name: "Login" })).toBeInTheDocument();
    expect(localStorage.getItem("trustek_user")).toBeNull();
  });
});

describe("temporary login", () => {
  it("signs up, logs out and logs back in", async () => {
    const user = userEvent.setup();
    renderAt("/auth");

    await user.click(await screen.findByRole("tab", { name: "Sign Up" }));
    await user.type(screen.getByLabelText("Name"), "Asha");
    await user.type(screen.getByLabelText("Email"), "asha@example.com");
    await user.type(screen.getByLabelText("Password"), "secret1");
    await user.click(screen.getByRole("button", { name: "Sign Up" }));

    expect(await screen.findByText("Welcome, Asha")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /logout/i }));
    await user.click(await screen.findByRole("button", { name: "Get Started" }));

    await user.type(await screen.findByLabelText("Email"), "asha@example.com");
    await user.type(screen.getByLabelText("Password"), "secret1");
    await user.click(screen.getByRole("button", { name: "Login" }));

    expect(await screen.findByText("Welcome, Asha")).toBeInTheDocument();
  });
});
