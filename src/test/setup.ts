import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";

afterEach(() => {
  // Some test files run in the Node environment, without a DOM.
  if (typeof window === "undefined") return;
  cleanup();
  localStorage.clear();
  window.history.pushState({}, "", "/");
});
