import { createRoot } from "react-dom/client";
import "@fontsource/mukta/400.css";
import "@fontsource/mukta/600.css";
import "@fontsource/mukta/700.css";
import "@fontsource-variable/anek-latin/wght.css";
import App from "./App.tsx";
import "./index.css";
import { ThemeProvider } from "./components/ThemeProvider";
import { LanguageProvider } from "./lib/i18n";

// Earlier versions kept a placeholder login, with unhashed passwords, in this browser. Remove it.
try {
  localStorage.removeItem("trustek_users");
  localStorage.removeItem("trustek_user");
} catch {
  // Storage is blocked, so there is nothing saved to remove.
}

createRoot(document.getElementById("root")!).render(
  <ThemeProvider defaultTheme="system" storageKey="trustek-theme">
    <LanguageProvider>
      <App />
    </LanguageProvider>
  </ThemeProvider>
);

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  // Makes the site installable on phones (and appear in the Android share menu).
  window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => undefined));
}

const analyticsToken = import.meta.env.VITE_CF_ANALYTICS_TOKEN;
if (import.meta.env.PROD && analyticsToken) {
  // Cloudflare Web Analytics: cookie-free visit counts, no personal data.
  const script = document.createElement("script");
  script.defer = true;
  script.src = "https://static.cloudflareinsights.com/beacon.min.js";
  script.dataset.cfBeacon = JSON.stringify({ token: analyticsToken });
  document.body.appendChild(script);
}
